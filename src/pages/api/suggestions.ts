import type { APIRoute } from 'astro';
import { checkRateLimit } from '../../lib/server/rate-limit';
import { createSuggestion, listApprovedPublicSuggestions } from '../../lib/server/repository';
import {
  errorJson,
  getClientIp,
  getEnv,
  internalErrorJson,
  json,
  parseJsonBody,
} from '../../lib/server/runtime';
import {
  buildModerationKeyboard,
  formatSuggestionTelegramHtml,
  sendTelegramNotification,
} from '../../lib/server/telegram';
import { verifyTurnstile } from '../../lib/server/turnstile';
import { suggestionCreateSchema } from '../../lib/server/validation';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  try {
    const env = await getEnv(locals);
    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

    const suggestions = await listApprovedPublicSuggestions(env.DB);
    return json(
      { ok: true, data: suggestions },
      { headers: { 'cache-control': 'public, max-age=120, stale-while-revalidate=600' } },
    );
  } catch (error) {
    return internalErrorJson('suggestions:GET', error);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const env = await getEnv(locals);
    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

    const clientIp = getClientIp(request);
    const rate = await checkRateLimit(env.PULSE_CACHE, `suggestions:${clientIp}`, {
      limit: 8,
      windowSeconds: 600,
    });
    if (!rate.allowed) {
      return errorJson(429, 'rate_limited', 'Too many submissions. Please try again later.');
    }

    const parsedBody = await parseJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = suggestionCreateSchema.safeParse(parsedBody.data);
    if (!validated.success) {
      return errorJson(
        400,
        'validation_error',
        'Invalid suggestion submission',
        validated.error.flatten().fieldErrors,
      );
    }

    const { turnstileToken, website: _honeypot, ...input } = validated.data;
    const turnstile = await verifyTurnstile(turnstileToken, env, clientIp);
    if (!turnstile.ok) {
      return errorJson(403, 'turnstile_failed', 'Human verification failed', turnstile.errorCodes);
    }

    const record = await createSuggestion(env.DB, {
      kind: input.kind,
      authorName: input.authorName,
      lang: input.lang,
      body: input.body,
      isPublic: input.isPublic,
    });

    await sendTelegramNotification(
      env,
      formatSuggestionTelegramHtml({
        kind: record.kind,
        authorName: record.author_name,
        lang: record.lang,
        isPublic: record.is_public === 1,
        body: record.body,
      }),
      buildModerationKeyboard('suggestions', record.id),
    );

    return json(
      {
        ok: true,
        data: {
          id: record.id,
          status: record.status,
          createdAt: record.created_at,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return internalErrorJson('suggestions:POST', error);
  }
};
