import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { env } from "./config/env";
import { connectRedis, disconnectRedis } from "./config/redis";
import { logger } from "./utils/logger";
import {
  startStudentExpiryScheduler,
  stopStudentExpiryScheduler,
} from "./services/studentBookingExpiry.service";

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

    const schedulerEnabled = process.env.ENABLE_STUDENT_EXPIRY_SCHEDULER === "true";
    if (schedulerEnabled) {
      startStudentExpiryScheduler();
    } else {
      logger.warn(
        "Student expiry scheduler is integrated in server.ts but kept disabled by default until shared inventory concurrency fixes in booking.service.ts and academic.service.ts are completed"
      );
    }

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      stopStudentExpiryScheduler();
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

