export interface RateLimitOptions {
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

/**
 * Fixed-window KV-backed rate limiter. When KV is not bound (e.g., local unit
 * tests without KV), allows the request while still returning structured metadata.
 */
export async function checkRateLimit(
  kv: KVNamespace | undefined,
  key: string,
  options: RateLimitOptions,
  nowMs: number = Date.now(),
): Promise<RateLimitResult> {
  const windowMs = options.windowSeconds * 1000;
  const bucket = Math.floor(nowMs / windowMs);
  const resetAt = (bucket + 1) * windowMs;

  if (!kv) {
    return {
      allowed: true,
      remaining: Math.max(0, options.limit - 1),
      resetAt,
    };
  }

  const kvKey = `rl:${key}:${bucket}`;
  const raw = await kv.get(kvKey);
  const current = raw ? Number.parseInt(raw, 10) || 0 : 0;

  if (current >= options.limit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt,
    };
  }

  const next = current + 1;
  await kv.put(kvKey, String(next), {
    expirationTtl: Math.max(60, options.windowSeconds + 10),
  });

  return {
    allowed: true,
    remaining: Math.max(0, options.limit - next),
    resetAt,
  };
}
