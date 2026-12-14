import crypto from "node:crypto";
import { getRedisClient } from "../config/redis";
import { logger } from "../utils/logger";
import { hashToken } from "./password.service";

interface OtpRecord {
  otpHash: string;
  attempts: number;
  expiresAt: number;
}

const OTP_TTL_SECONDS = 300; // 5 minutes
const MAX_OTP_ATTEMPTS = 5;
const OTP_KEY_PREFIX = "auth:student:otp:";

// Graceful in-memory fallback when Redis is not running locally
const memoryOtpStore = new Map<string, OtpRecord>();

function generateSixDigitOtp(): string {
  // Temporary fixed OTP for testing; restore crypto.randomInt(100000, 1000000) when SMS/email delivery is enabled
  return "123456";
}

async function readOtpRecord(key: string): Promise<OtpRecord | null> {
  const redis = getRedisClient();
  if (redis && redis.status === "ready") {
    try {
      const raw = await redis.get(`${OTP_KEY_PREFIX}${key}`);
      if (!raw) return null;
      return JSON.parse(raw) as OtpRecord;
    } catch (err) {
      logger.warn("Redis OTP read failed, checking memory fallback", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const record = memoryOtpStore.get(key) ?? null;
  if (record && record.expiresAt < Date.now()) {
    memoryOtpStore.delete(key);
    return null;
  }
  return record;
}

async function writeOtpRecord(key: string, record: OtpRecord): Promise<void> {
  const ttl = Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 1000));
  const redis = getRedisClient();
  if (redis && redis.status === "ready") {
    try {
      await redis.set(`${OTP_KEY_PREFIX}${key}`, JSON.stringify(record), "EX", ttl);
      return;
    } catch (err) {
      logger.warn("Redis OTP write failed, using memory fallback", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  memoryOtpStore.set(key, record);
}

async function deleteOtpRecord(key: string): Promise<void> {
  const redis = getRedisClient();
  if (redis && redis.status === "ready") {
    try {
      await redis.del(`${OTP_KEY_PREFIX}${key}`);
    } catch {
      // Ignore cleanup errors
    }
  }
  memoryOtpStore.delete(key);
}

export async function issueStudentOtp(userId: string): Promise<{
  otp: string;
  expiresInSeconds: number;
}> {
  const otp = generateSixDigitOtp();
  const record: OtpRecord = {
    otpHash: hashToken(otp),
    attempts: 0,
    expiresAt: Date.now() + OTP_TTL_SECONDS * 1000,
  };

  await writeOtpRecord(userId, record);

  return {
    otp,
    expiresInSeconds: OTP_TTL_SECONDS,
  };
}

export async function verifyStudentOtp(
  userId: string,
  otp: string
): Promise<{ valid: boolean; reason?: "EXPIRED_OR_MISSING" | "TOO_MANY_ATTEMPTS" | "MISMATCH" }> {
  const record = await readOtpRecord(userId);
  if (!record || record.expiresAt < Date.now()) {
    await deleteOtpRecord(userId);
    return { valid: false, reason: "EXPIRED_OR_MISSING" };
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    await deleteOtpRecord(userId);
    return { valid: false, reason: "TOO_MANY_ATTEMPTS" };
  }

  const candidateHash = Buffer.from(hashToken(otp), "hex");
  const storedHash = Buffer.from(record.otpHash, "hex");
  const isMatch =
    candidateHash.length === storedHash.length &&
    crypto.timingSafeEqual(candidateHash, storedHash);

  if (!isMatch) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      await deleteOtpRecord(userId);
      return { valid: false, reason: "TOO_MANY_ATTEMPTS" };
    }
    await writeOtpRecord(userId, { ...record, attempts: nextAttempts });
    return { valid: false, reason: "MISMATCH" };
  }

  await deleteOtpRecord(userId);
  return { valid: true };
}

