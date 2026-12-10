import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/appError";

/** Blocks consultancy endpoints when consultancy features are disabled via env. */
export function requireConsultancyEnabled(
  _req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!env.CONSULTANCY_ENABLED) {
    next(
      new AppError(
        "Consultancy features are currently disabled",
        403,
        "CONSULTANCY_DISABLED"
      )
    );
    return;
  }
  next();
}

