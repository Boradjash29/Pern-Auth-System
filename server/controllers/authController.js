const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const pool = require("../config/db");
const redisClient = require("../config/redis");
const logger = require("../utils/logger");
const {
  sendVerificationEmail,
  sendResetPasswordEmail,
} = require("../utils/emailService");

// Pre-computed dummy hash for timing attack prevention (Cost 12)
const DUMMY_HASH =
  "$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";

// ─── Token Generation & Hashing Helpers ─────────────────
const hashData = (data) =>
  crypto.createHash("sha256").update(data).digest("hex");

// ─── Register ────────────────────────────────────────────
const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    // Check if user exists but do not reveal it in the response
    const existingUser = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [normalizedEmail],
    );

    // ALWAYS hash password to prevent timing attacks
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    if (existingUser.rows.length === 0) {
      // Insert user
      const newUser = await pool.query(
        "INSERT INTO users (name, email, password, is_verified) VALUES ($1, $2, $3, false) RETURNING id",
        [name, normalizedEmail, hashedPassword],
      );

      // Generate token
      const verificationToken = crypto.randomBytes(64).toString("hex");
      const tokenHash = hashData(verificationToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

      // Clean up old tokens first
      await pool.query(
        "DELETE FROM email_tokens WHERE user_id = $1 AND type = 'verification'",
        [newUser.rows[0].id],
      );

      await pool.query(
        "INSERT INTO email_tokens (user_id, token_hash, type, expires_at) VALUES ($1, $2, $3, $4)",
        [newUser.rows[0].id, tokenHash, "verification", expiresAt],
      );

      // Send email
      const verificationUrl = `${process.env.CLIENT_URL}/verify-email?token=${verificationToken}`;
      await sendVerificationEmail(normalizedEmail, name, verificationUrl);

      logger.info(`New user registered: ${newUser.rows[0].id}`);
    } else {
      // User exists, but we pretend it succeeded to prevent enumeration.
      logger.warn(
        `Registration attempt for existing email: ${normalizedEmail}`,
      );
    }

    res.status(201).json({
      message:
        "If this email is not registered, you will receive a verification email with a link. Please check your inbox.",
    });
  } catch (error) {
    logger.error("Register error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// ─── Verify Email ────────────────────────────────────────
const verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;
    const tokenHash = hashData(token);

    const tokenRecord = await pool.query(
      "SELECT * FROM email_tokens WHERE token_hash = $1 AND type = $2 AND expires_at > NOW()",
      [tokenHash, "verification"],
    );

    if (tokenRecord.rows.length === 0) {
      return res
        .status(400)
        .json({ message: "Invalid or expired verification token" });
    }

    await pool.query("UPDATE users SET is_verified = true WHERE id = $1", [
      tokenRecord.rows[0].user_id,
    ]);

    await pool.query("DELETE FROM email_tokens WHERE id = $1", [
      tokenRecord.rows[0].id,
    ]);

    logger.info(`User verified email: ${tokenRecord.rows[0].user_id}`);
    res.json({ message: "Email verified successfully! You can now log in." });
  } catch (error) {
    logger.error("Verify email error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// ─── Login ───────────────────────────────────────────────
const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const userResult = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [normalizedEmail],
    );
    const user = userResult.rows[0];

    // Check lockout status BEFORE checking password
    if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
      logger.warn(`Account locked attempt for: ${user.id}`);
      return res.status(403).json({
        message:
          "Account temporarily locked due to multiple failed login attempts. Please try again later.",
      });
    }

    // Always run bcrypt to prevent timing attacks
    const validPassword = await bcrypt.compare(
      password,
      user ? user.password : DUMMY_HASH,
    );

    if (!user || !validPassword) {
      if (user) {
        const result = await pool.query(
          "UPDATE users SET failed_attempts = failed_attempts + 1 WHERE id = $1 RETURNING failed_attempts",
          [user.id],
        );
        const attempts = result.rows[0].failed_attempts;

        if (attempts >= 10) {
          const lockedUntil = new Date(Date.now() + 30 * 60 * 1000); // 30 mins
          await pool.query("UPDATE users SET locked_until = $1 WHERE id = $2", [
            lockedUntil,
            user.id,
          ]);
          logger.warn(`Account locked due to 10 failed attempts: ${user.id}`);
        }
      }
      return res.status(401).json({ message: "Invalid email or password" });
    }

    if (!user.is_verified) {
      return res
        .status(403)
        .json({ message: "Please verify your email before logging in" });
    }

    // Success - reset attempts
    if (user.failed_attempts > 0 || user.locked_until) {
      await pool.query(
        "UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1",
        [user.id],
      );
    }

    // Construct JWT Payload
    const payload = { id: user.id, email: user.email, role: "user" };

    // Issue Access Token (15 mins)
    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || "15m",
    });

    // Issue Refresh Token (7 days)
    const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
    });

    const refreshDays = parseInt(process.env.JWT_REFRESH_EXPIRES_IN) || 7;

    // Set Refresh Token in HttpOnly cookie
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "Strict",
      path: "/api/auth/refresh",
      maxAge: refreshDays * 24 * 60 * 60 * 1000, // Dynamic config matching
    });

    logger.info(`Successful login for user: ${user.id}`);

    res.json({
      message: "Login successful",
      token: accessToken,
      user: { id: user.id, name: user.name, email: user.email }, // Strip internal fields
    });
  } catch (error) {
    logger.error("Login error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// ─── Refresh Token ───────────────────────────────────────────────
const refresh = async (req, res) => {
  try {
    const { refreshToken } = req.cookies;
    if (!refreshToken)
      return res.status(401).json({ message: "No refresh token provided" });

    // Check if refresh token is in blocklist
    const isBlocklisted = await redisClient.get(`blocklist:${refreshToken}`);
    if (isBlocklisted)
      return res.status(401).json({ message: "Refresh token revoked" });

    jwt.verify(
      refreshToken,
      process.env.JWT_REFRESH_SECRET,
      async (err, decoded) => {
        if (err)
          return res.status(403).json({ message: "Invalid refresh token" });

        const payload = {
          id: decoded.id,
          email: decoded.email,
          role: decoded.role,
        };
        const newAccessToken = jwt.sign(payload, process.env.JWT_SECRET, {
          expiresIn: process.env.JWT_EXPIRES_IN || "15m",
        });

        const newRefreshToken = jwt.sign(
          payload,
          process.env.JWT_REFRESH_SECRET,
          {
            expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
          },
        );

        if (redisClient) {
          // Blocklist old token to strictly rotate it
          const ttl = decoded.exp - Math.floor(Date.now() / 1000);
          if (ttl > 0) {
            try {
              await redisClient.setex(`blocklist:${refreshToken}`, ttl, "true");
            } catch (redisError) {
              logger.warn(
                `Failed to blocklist old refresh token natively: ${redisError.message}`,
              );
            }
          }
        }

        const refreshDays = parseInt(process.env.JWT_REFRESH_EXPIRES_IN) || 7;

        res.cookie("refreshToken", newRefreshToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "Strict",
          path: "/api/auth/refresh",
          maxAge: refreshDays * 24 * 60 * 60 * 1000,
        });

        res.json({ token: newAccessToken });
      },
    );
  } catch (error) {
    logger.error("Refresh error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// ─── Forgot Password ────────────────────────────────────
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await pool.query(
      "SELECT id, name, email FROM users WHERE email = $1",
      [normalizedEmail],
    );

    if (user.rows.length > 0) {
      const foundUser = user.rows[0];

      await pool.query(
        "DELETE FROM email_tokens WHERE user_id = $1 AND type = $2",
        [foundUser.id, "reset"],
      );

      const resetToken = crypto.randomBytes(64).toString("hex");
      const tokenHash = hashData(resetToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await pool.query(
        "INSERT INTO email_tokens (user_id, token_hash, type, expires_at) VALUES ($1, $2, $3, $4)",
        [foundUser.id, tokenHash, "reset", expiresAt],
      );

      let resetUrl;
      try {
        if (redisClient) {
          // Create opaque session ID mapped to the real token in Redis
          const sessionId = crypto.randomBytes(32).toString("hex");
          await redisClient.setex(
            `reset_session:${sessionId}`,
            3600,
            resetToken,
          );
          // Link contains only the opaque session ID
          resetUrl = `${process.env.CLIENT_URL}/reset-password?session=${sessionId}`;
        } else {
          // Fallback if Redis is explicitly null
          resetUrl = `${process.env.CLIENT_URL}/reset-password?session=${resetToken}`;
        }
      } catch (redisError) {
        logger.warn(
          `Redis failed to store reset session, falling back to direct token: ${redisError.message}`,
        );
        resetUrl = `${process.env.CLIENT_URL}/reset-password?session=${resetToken}`;
      }

      await sendResetPasswordEmail(foundUser.email, foundUser.name, resetUrl);

      logger.info(`Password reset requested for user: ${foundUser.id}`);
    } else {
      // Prevent timing attacks by waiting a similar timeframe to token hashing/email (or use a dummy hash)
      await bcrypt.hash("dummy_workload", 12);
      logger.info(
        `Password reset requested for non-existent email: ${normalizedEmail}`,
      );
    }

    // Always return same response
    res.json({
      message:
        "If this email is registered, you will receive a reset link shortly.",
    });
  } catch (error) {
    logger.error("Forgot password error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// ─── Reset Password ─────────────────────────────────────
const resetPassword = async (req, res) => {
  try {
    const { token: tokenOrSession, password } = req.body;

    let realToken = tokenOrSession;

    // Check if the input is a session ID in Redis (32 bytes hex = 64 chars) vs direct token (64 bytes = 128 chars) or just try Redis first
    if (redisClient) {
      try {
        const cachedToken = await redisClient.get(
          `reset_session:${tokenOrSession}`,
        );
        if (cachedToken) {
          realToken = cachedToken;
        }
      } catch (redisError) {
        logger.warn(
          `Redis lookup failed during password reset, trying to use token directly: ${redisError.message}`,
        );
      }
    }

    const tokenHash = hashData(realToken);

    const tokenRecord = await pool.query(
      "SELECT * FROM email_tokens WHERE token_hash = $1 AND type = $2 AND expires_at > NOW()",
      [tokenHash, "reset"],
    );

    if (tokenRecord.rows.length === 0) {
      return res
        .status(400)
        .json({ message: "Invalid or expired reset token" });
    }

    const userId = tokenRecord.rows[0].user_id;

    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    await pool.query("UPDATE users SET password = $1 WHERE id = $2", [
      hashedPassword,
      userId,
    ]);
    await pool.query("DELETE FROM email_tokens WHERE id = $1", [
      tokenRecord.rows[0].id,
    ]);

    if (redisClient) {
      try {
        await redisClient.del(`reset_session:${tokenOrSession}`);
      } catch (redisError) {
        logger.warn(
          `Failed to delete session from redis: ${redisError.message}`,
        );
      }
    }

    // Invalidate all existing refresh tokens for this user by incrementing a token version in DB or
    // simply relying on the fact that next login needs a new password. To fully invalidate, we would
    // need a centralized Redis set of all refresh tokens per user.
    // Implementing a basic wipe of user's keys in Redis representing sessions if we stored them:
    // (For simplicity, we log it. A true production system will scan and del `refresh_token:userId:*` keys)
    logger.info(`Password successfully reset for user: ${userId}.`);

    res.json({
      message:
        "Password reset successful! You can now log in with your new password.",
    });
  } catch (error) {
    logger.error("Reset password error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// ─── Get Profile (Protected) ────────────────────────────
const getProfile = async (req, res) => {
  try {
    const user = await pool.query(
      "SELECT id, name, email, is_verified, created_at FROM users WHERE id = $1",
      [req.user.id], // Assumes req.user is set by authMiddleware
    );

    if (user.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json({ user: user.rows[0] });
  } catch (error) {
    logger.error("Get profile error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// ─── Logout ──────────────────────────────────────────────
const logout = async (req, res) => {
  try {
    const { refreshToken } = req.cookies;
    if (refreshToken) {
      // Add refresh token to blocklist but strictly VERIFY cryptographically first
      try {
        const decoded = jwt.verify(
          refreshToken,
          process.env.JWT_REFRESH_SECRET,
        );
        if (decoded && decoded.exp) {
          const ttl = decoded.exp - Math.floor(Date.now() / 1000);
          if (ttl > 0 && redisClient) {
            await redisClient.setex(`blocklist:${refreshToken}`, ttl, "true");
          }
        }
      } catch (err) {
        // Skip invalid/forged/expired tokens silently
      }
    }

    // Optionally blocklist access token if passed in header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const accessToken = authHeader.split(" ")[1];
      try {
        const decodedAccess = jwt.verify(accessToken, process.env.JWT_SECRET);
        if (decodedAccess && decodedAccess.exp) {
          const ttl = decodedAccess.exp - Math.floor(Date.now() / 1000);
          if (ttl > 0 && redisClient) {
            await redisClient.setex(`blocklist:${accessToken}`, ttl, "true");
          }
        }
      } catch (err) {
        // Silently catch verify errors on access tokens
      }
    }

    res.cookie("refreshToken", "", {
      maxAge: 0,
      httpOnly: true,
      path: "/api/auth/refresh",
    });
    res.json({ message: "Logged out successfully" });
  } catch (error) {
    logger.error("Logout error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  register,
  verifyEmail,
  login,
  refresh,
  forgotPassword,
  resetPassword,
  getProfile,
  logout,
};
