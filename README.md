# Premium PERN Auth System

A high-performance, secure, and visually stunning Full-Stack Authentication System built with the PERN (PostgreSQL, Express, React, Node.js) stack. This project features a premium glassmorphic UI, security-hardened backend, and a robust JWT-based session management system.

## ✨ Key Features

- **Premium UI/UX**: Modern, responsive design with dark mode, glassmorphism, and smooth micro-animations using `framer-motion`.
- **Secure Authentication**: JWT-based auth with HttpOnly cookies for refresh tokens.
- **Security Hardening**:
  - **Timing Attack Protection**: Buffering login and registration flows to prevent user enumeration.
  - **Strict Refresh Rotation**: Auto-invalidates used refresh tokens and issues new ones.
  - **Atomic Lockout Counter**: Prevents brute-force bypass via race conditions.
  - **XSS/CSRF Protection**: Native Helmet security headers and strict CORS configuration.
- **Redis Resilience**: High-availability caching with graceful fallback for local development.
- **Email Integration**: Automated transactional emails for verification and password resets via Nodemailer.
- **Centralized Logging**: Structured logging using Winston for production monitoring.

## 🚀 Tech Stack

**Frontend:**

- React (Vite)
- Framer Motion (Animations)
- Lucide React (Icons)
- Axios (API Client)
- Tailwind CSS

**Backend:**

- Node.js & Express
- PostgreSQL (Database)
- Redis (Session Caching & Rate Limiting)
- JWT (Authentication)
- Winston (Logging)

## 🛠️ Getting Started

### Prerequisites

- Node.js (v18+)
- PostgreSQL
- Redis (Optional, fallback provided)

### 1. Clone the Repository

```bash
git clone https://github.com/Boradjash29/Pern-Auth-System.git
cd Pern-Auth-System
```

### 2. Backend Setup

```bash
cd server
npm install
```

Create a `.env` file in the `server` directory and configure the following:

```env
PORT=5000
DATABASE_URL=postgres://user:password@localhost:5432/auth_db
JWT_SECRET=your_access_token_secret
JWT_REFRESH_SECRET=your_refresh_token_secret
CLIENT_URL=http://localhost:5173
REDIS_URL=redis://localhost:6379

# Email Config
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_app_password
```

### 3. Database Initialization

Run the provided SQL script to set up your tables:

```bash
psql -d auth_db -f config/init.sql
```

### 4. Frontend Setup

```bash
cd ../client
npm install
```

### 5. Run the Application

**Backend:**

```bash
cd server
npm run dev
```

**Frontend:**

```bash
cd client
npm run dev
```

## 📝 License

This project is licensed under the ISC License.
