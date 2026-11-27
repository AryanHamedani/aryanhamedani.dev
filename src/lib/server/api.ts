import type { z } from 'zod';
import { checkRateLimit, type RateLimitOptions } from './rate-limit';
import { errorJson, getClientIp, getEnv, parseJsonBody } from './runtime';
import { verifyAdminRequest } from './security';
import { verifyTurnstile } from './turnstile';
import type { AppEnv } from './types';

export type EnvWithDb = AppEnv & { DB: D1Database };

export async function requireAdminDb(
  request: Request,
  locals: unknown,
): Promise<{ ok: true; env: EnvWithDb } | { ok: false; response: Response }> {
  const env = await getEnv(locals);

  const authorized = await verifyAdminRequest(request, env);
  if (!authorized) {
    return {
      ok: false,
      response: errorJson(401, 'unauthorized', 'Admin authentication required'),
    };
  }

  if (!env.DB) {
    return {
      ok: false,
      response: errorJson(503, 'db_unavailable', 'Database binding is not configured'),
    };
  }

  return { ok: true, env: env as EnvWithDb };
}

interface PublicSubmissionBase {
  turnstileToken: string;
  website: string;
}

export interface ParsePublicSubmissionOptions<TSchema extends z.ZodType<PublicSubmissionBase>> {
  request: Request;
  locals: unknown;
  bucket: string;
  rateLimit: RateLimitOptions;
  rateLimitMessage: string;
  schema: TSchema;
  validationMessage: string;
}

export async function parsePublicSubmission<TSchema extends z.ZodType<PublicSubmissionBase>>({
  request,
  locals,
  bucket,
  rateLimit,
  rateLimitMessage,
  schema,
  validationMessage,
}: ParsePublicSubmissionOptions<TSchema>): Promise<
  | {
      ok: true;
      env: EnvWithDb;
      data: Omit<z.infer<TSchema>, 'turnstileToken' | 'website'>;
    }
  | { ok: false; response: Response }
> {
  const env = await getEnv(locals);
  if (!env.DB) {
    return {
      ok: false,
      response: errorJson(503, 'db_unavailable', 'Database binding is not configured'),
    };
  }

  const clientIp = await getClientIp(request, env);
  const rate = await checkRateLimit(env.PULSE_CACHE, `${bucket}:${clientIp}`, rateLimit);
  if (!rate.allowed) {
    return {
      ok: false,
      response: errorJson(429, 'rate_limited', rateLimitMessage),
    };
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody;

  const validated = schema.safeParse(parsedBody.data);
  if (!validated.success) {
    return {
      ok: false,
      response: errorJson(
        400,
        'validation_error',
        validationMessage,
        validated.error.flatten().fieldErrors,
      ),
    };
  }

  const { turnstileToken, website: _honeypot, ...input } = validated.data;
  const turnstile = await verifyTurnstile(turnstileToken, env, clientIp);
  if (!turnstile.ok) {
    return {
      ok: false,
      response: errorJson(403, 'turnstile_failed', 'Human verification failed', turnstile.errorCodes),
    };
  }

  return {
    ok: true,
    env: env as EnvWithDb,
    data: input as Omit<z.infer<TSchema>, 'turnstileToken' | 'website'>,
  };
}
