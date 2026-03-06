const Redis = require("ioredis");
const logger = require("../utils/logger");

const redisClient = new Redis(
  process.env.REDIS_URL || "redis://localhost:6379",
  {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: true, // Re-enable to prevent immediate crash, handled by maxRetriesPerRequest
    retryStrategy(times) {
      if (times > 3) {
        logger.error(
          "Redis connection failed. Running without Redis cache/rate-limiting.",
        );
        return null; // Stop retrying
      }
      return Math.min(times * 50, 2000);
    },
  },
);

redisClient.on("connect", () => {
  logger.info("Connected to Redis server successfully.");
});

redisClient.on("error", (err) => {
  // Prevent unhandled error crashes
  logger.error(`Redis error: ${err.message}`);
});

module.exports = redisClient;
