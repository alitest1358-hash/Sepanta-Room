/**
 * Minimal in-process rate limiting (no extra dependencies).
 *
 * Suitable for a single-instance deployment (the hotel's own server). If the
 * API is ever scaled horizontally, swap the Map for Redis — the middleware
 * interface can stay the same.
 */
import type { NextFunction, Request, Response } from "express";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
let callsSinceSweep = 0;

/** Periodically drop expired buckets so memory stays bounded. */
function sweep(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export type RateLimitOptions = {
  /** Time window in milliseconds. */
  windowMs: number;
  /** Max requests allowed per key per window. */
  max: number;
  /** Used in error messages and tests, e.g. "order creation". */
  name: string;
  /** Key extractor. Defaults to the client IP (trust proxy is enabled). */
  keyOf?: (req: Request) => string;
};

export function rateLimit({
  windowMs,
  max,
  name,
  keyOf = (req) => req.ip ?? "unknown",
}: RateLimitOptions) {
  return function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    const now = Date.now();
    if (++callsSinceSweep >= 500) {
      callsSinceSweep = 0;
      sweep(now);
    }

    const key = `${name}:${keyOf(req)}`;
    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((bucket.resetAt - now) / 1000),
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        error: `Too many requests. Please try again in ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"}.`,
      });
      return;
    }
    next();
  };
}

/** Test helper: clears all buckets. */
export function resetRateLimits(): void {
  buckets.clear();
}
