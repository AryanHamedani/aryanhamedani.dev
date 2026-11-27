import type { AppEnv } from './types';

interface TestLocals {
  __testEnv?: AppEnv;
  runtime?: {
    env?: AppEnv;
  };
}

/**
 * Resolves Cloudflare Worker bindings and environment variables.
 * Uses `cloudflare:workers` in Astro 7 / @astrojs/cloudflare v14 and falls back
 * to injected test locals when running under Node/Vitest.
 */
export async function getEnv(locals?: unknown): Promise<AppEnv> {
  const testLocals = locals as TestLocals | undefined;
  if (testLocals?.__testEnv) {
    return testLocals.__testEnv;
  }

  try {
    const cf = await import('cloudflare:workers');
    if (cf && 'env' in cf && cf.env) {
      return cf.env as unknown as AppEnv;
    }
  } catch {
    // Not running inside workerd (e.g., Node/Vitest unit tests)
  }

  try {
    if (testLocals?.runtime?.env) {
      return testLocals.runtime.env;
    }
  } catch {
    // Astro v6/v7 throws on locals.runtime.env getter inside workerd
  }

  return {};
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  if (!headers.has('cache-control')) {
    headers.set('cache-control', 'no-store');
  }
  headers.set('x-content-type-options', 'nosniff');
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function errorJson(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  return json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status },
  );
}

export function internalErrorJson(context: string, error: unknown): Response {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`[api:${context}]`, detail);
  return errorJson(500, 'internal_error', 'An unexpected server error occurred');
}

export async function parseJsonBody(
  request: Request,
  maxBytes = 32_768,
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const contentLength = request.headers.get('content-length');
  if (contentLength && Number.parseInt(contentLength, 10) > maxBytes) {
    return {
      ok: false,
      response: errorJson(413, 'payload_too_large', 'Request body is too large'),
    };
  }

  try {
    const raw = await request.text();
    if (raw.length > maxBytes) {
      return {
        ok: false,
        response: errorJson(413, 'payload_too_large', 'Request body is too large'),
      };
    }
    const parsed = JSON.parse(raw);
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      response: errorJson(400, 'invalid_json', 'Request body must be valid JSON'),
    };
  }
}
