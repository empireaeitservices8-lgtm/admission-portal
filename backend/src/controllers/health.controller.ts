import type { Request, Response } from "express";
import { prisma } from "../config/database";
import { getRedisClient } from "../config/redis";
import { sendSuccess } from "../utils/apiResponse";

export async function healthCheck(_req: Request, res: Response): Promise<void> {
  let dbStatus = "down";
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = "up";
  } catch {
    dbStatus = "down";
  }

  let redisStatus = "down";
  const redis = getRedisClient();
  if (redis && redis.status === "ready") {
    redisStatus = "up";
  }

  sendSuccess(
    res,
    {
      status: dbStatus === "up" ? "healthy" : "degraded",
      timestamp: new Date().toISOString(),
      services: {
        database: dbStatus,
        redis: redisStatus,
      },
    },
    "Health check"
  );
}

