import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { AppError } from "../utils/appError";

export function validate(schema: ZodTypeAny) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const result = await schema.safeParseAsync({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      next(new AppError("Validation failed", 400, "VALIDATION_ERROR", details));
      return;
    }

    const parsed = result.data as {
      body?: unknown;
      query?: Record<string, unknown>;
      params?: Record<string, string>;
    };

    if (parsed.body !== undefined) {
      req.body = parsed.body;
    }
    if (parsed.query !== undefined) {
      Object.assign(req.query, parsed.query);
    }
    if (parsed.params !== undefined) {
      Object.assign(req.params, parsed.params);
    }

    next();
  };
}

