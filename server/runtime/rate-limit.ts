export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Zero-DB-cost in-isolate sliding-window rate limiter for Cloudflare Workers
 * and local Node runtime. Caps memory to maxKeys entries by evicting oldest.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(private readonly maxKeys = 2000) {}

  consume(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
    if (limit <= 0) {
      return { allowed: true, remaining: Number.POSITIVE_INFINITY, retryAfterSeconds: 0 };
    }
    const cutoff = now - windowMs;
    const existing = this.buckets.get(key);
    const active = existing ? existing.filter(timestamp => timestamp > cutoff) : [];

    if (active.length >= limit) {
      const oldest = active[0] ?? now;
      const retryAfterMs = Math.max(1000, oldest + windowMs - now);
      this.buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000)
      };
    }

    active.push(now);
    this.buckets.delete(key);
    this.buckets.set(key, active);

    if (this.buckets.size > this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) this.buckets.delete(oldestKey);
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - active.length),
      retryAfterSeconds: 0
    };
  }
}
