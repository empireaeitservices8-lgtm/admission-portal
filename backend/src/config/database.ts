import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { env } from "./env";
import { logger } from "../utils/logger";

function buildMariaDbConfig(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const database = url.pathname.replace(/^\//, "");
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 4000,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: database || "test",
    connectionLimit: 10,
    // mariadb defaults connectTimeout to 1000ms, which can abort TiDB Cloud TLS handshakes
    connectTimeout: 15000,
    acquireTimeout: 20000,
    keepAliveDelay: 30000,
    ssl: {
      minVersion: "TLSv1.2" as const,
      rejectUnauthorized: true,
    },
  };
}

const globalForPrisma = globalThis as unknown as {
  __prisma?: PrismaClient;
};

const adapter = new PrismaMariaDb(buildMariaDbConfig(env.DATABASE_URL));

export const prisma =
  globalForPrisma.__prisma ??
  new PrismaClient({
    adapter,
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (env.NODE_ENV !== "production") {
  globalForPrisma.__prisma = prisma;
}

export async function connectDatabase(maxAttempts = 3): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      logger.info("Connected to TiDB Cloud via Prisma (TLS enabled)");
      return;
    } catch (err) {
      const driverCause = (
        err as { meta?: { driverAdapterError?: { cause?: { cause?: unknown } } } }
      )?.meta?.driverAdapterError?.cause?.cause;

      if (attempt >= maxAttempts) {
        logger.error("TiDB Cloud connection failed", {
          attempt,
          cause: driverCause ?? (err instanceof Error ? err.message : String(err)),
        });
        throw err;
      }

      logger.warn(`TiDB Cloud connection attempt ${attempt}/${maxAttempts} failed; retrying...`, {
        cause: driverCause ?? (err instanceof Error ? err.message : String(err)),
      });
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  logger.info("Disconnected from TiDB Cloud");
}

