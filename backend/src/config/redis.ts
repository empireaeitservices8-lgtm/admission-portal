import Redis from "ioredis";
import { env } from "./env";
import { logger } from "../utils/logger";

let redisClient: Redis | null = null;
let redisAvailable = false;

export function getRedisClient(): Redis | null {
  if (redisClient) return redisClient;

  try {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy: (times) => {
        if (times > 3) return null;
        return Math.min(times * 200, 1000);
      },
      ...(env.REDIS_TLS ? { tls: {} } : {}),
    });

    redisClient.on("ready", () => {
      redisAvailable = true;
      logger.info("Redis client ready");
    });

    redisClient.on("error", (err) => {
      redisAvailable = false;
      logger.warn("Redis connection error (falling back gracefully)", {
        error: err.message,
      });
    });

    redisClient.on("close", () => {
      redisAvailable = false;
    });
  } catch (err) {
    logger.warn("Failed to initialize Redis client", {
      error: err instanceof Error ? err.message : String(err),
    });
    redisClient = null;
  }

  return redisClient;
}

export async function connectRedis(): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;
  try {
    await client.connect();
    await client.ping();
    redisAvailable = true;
    return true;
  } catch {
    redisAvailable = false;
    return false;
  }
}

export async function disconnectRedis(): Promise<void> {
  if (!redisClient) return;
  try {
    await redisClient.quit();
  } catch {
    redisClient.disconnect();
  } finally {
    redisAvailable = false;
    redisClient = null;
  }
}

const BLACKLIST_PREFIX = "auth:blacklist:";

export async function blacklistAccessToken(jti: string, ttlSeconds: number): Promise<void> {
  if (!redisClient || !redisAvailable || ttlSeconds <= 0) return;
  try {
    await redisClient.set(`${BLACKLIST_PREFIX}${jti}`, "1", "EX", ttlSeconds);
  } catch (err) {
    logger.warn("Failed to blacklist access token in Redis", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function isAccessTokenBlacklisted(jti: string): Promise<boolean> {
  if (!redisClient || !redisAvailable) return false;
  try {
    const val = await redisClient.get(`${BLACKLIST_PREFIX}${jti}`);
    return val === "1";
  } catch {
    return false;
  }
}

