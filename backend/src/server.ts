import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { env } from "./config/env";
import { connectRedis, disconnectRedis } from "./config/redis";
import { logger } from "./utils/logger";

async function startServer() {
  try {
    await connectDatabase();
    const redisConnected = await connectRedis();
    if (!redisConnected) {
      logger.warn("Starting without active Redis connection (graceful fallback)");
    }

    const app = createApp();
    const server = app.listen(env.PORT, () => {
      logger.info(`SeatBlock backend listening on port ${env.PORT}`);
    });

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        await disconnectRedis();
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
  } catch (err) {
    logger.error("Failed to start server", {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }
}

void startServer();

