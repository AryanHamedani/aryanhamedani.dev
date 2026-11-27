import type { AppEnv } from './types';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface TurnstileResult {
  ok: boolean;
  errorCodes: string[];
}

interface TurnstileApiResponse {
  success?: boolean;
  'error-codes'?: string[];
}

/**
 * Verifies a Cloudflare Turnstile token. Strictly fail-closed: missing secret,
 * missing token, non-2xx responses, network failures, or malformed JSON all
 * return `{ ok: false }`.
 */
export async function verifyTurnstile(
  token: string | undefined | null,
  env: Pick<AppEnv, 'TURNSTILE_SECRET_KEY'>,
  remoteIp?: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<TurnstileResult> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { ok: false, errorCodes: ['missing-secret-key'] };
  }

  const trimmedToken = token?.trim();
  if (!trimmedToken) {
    return { ok: false, errorCodes: ['missing-input-response'] };
  }

  const body = new URLSearchParams();
  body.set('secret', secret);
  body.set('response', trimmedToken);
  if (remoteIp && remoteIp !== 'unknown') {
    body.set('remoteip', remoteIp);
  }

  try {
    const response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      return { ok: false, errorCodes: [`http-${response.status}`] };
    }

    const payload = (await response.json()) as TurnstileApiResponse;
    if (payload && payload.success === true) {
      return { ok: true, errorCodes: [] };
    }

    return {
      ok: false,
      errorCodes: Array.isArray(payload?.['error-codes'])
        ? payload['error-codes']
        : ['verification-failed'],
    };
  } catch {
    return { ok: false, errorCodes: ['network-error'] };
  }
}
