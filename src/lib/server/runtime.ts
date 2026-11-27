import { timingSafeEqual } from './security';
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

function normalizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 45) return null;
  if (!/^[0-9a-fA-F:.]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Extracts the visitor IP address safely behind ArvanCloud CDN + Cloudflare Workers.
 *
 * When `ARVAN_ORIGIN_SECRET` is configured and matches the incoming `X-Origin-Auth`
 * header (timing-safe), the request is trusted as coming from ArvanCloud CDN and we
 * prefer `ar-real-ip` -> first valid IP in `x-forwarded-for` -> `cf-connecting-ip`.
 * Otherwise (unconfigured secret or untrusted/direct `*.workers.dev` request), we
 * only trust Cloudflare's `cf-connecting-ip` so clients cannot spoof proxy headers.
 */
export async function getClientIp(
  request: Request,
  env?: Pick<AppEnv, 'ARVAN_ORIGIN_SECRET'>,
): Promise<string> {
  const expectedSecret = env?.ARVAN_ORIGIN_SECRET?.trim();
  if (expectedSecret) {
    const providedSecret = request.headers.get('x-origin-auth')?.trim() ?? '';
    if (providedSecret && (await timingSafeEqual(providedSecret, expectedSecret))) {
      const arRealIp = normalizeIpCandidate(request.headers.get('ar-real-ip'));
      if (arRealIp) return arRealIp;

      const forwarded = request.headers.get('x-forwarded-for');
      if (forwarded) {
        for (const hop of forwarded.split(',')) {
          const candidate = normalizeIpCandidate(hop);
          if (candidate) return candidate;
        }
      }
    }
  }

  const cfIp = normalizeIpCandidate(request.headers.get('cf-connecting-ip'));
  if (cfIp) return cfIp;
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
