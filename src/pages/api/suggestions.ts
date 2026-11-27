import type { APIRoute } from 'astro';
import { parsePublicSubmission } from '../../lib/server/api';
import { createSuggestion, listApprovedPublicSuggestions } from '../../lib/server/repository';
import { errorJson, getEnv, internalErrorJson, json } from '../../lib/server/runtime';
import {
  buildModerationKeyboard,
  formatSuggestionTelegramHtml,
  sendTelegramNotification,
} from '../../lib/server/telegram';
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
    const parsed = await parsePublicSubmission({
      request,
      locals,
      bucket: 'suggestions',
      rateLimit: { limit: 8, windowSeconds: 600 },
      rateLimitMessage: 'Too many submissions. Please try again later.',
      schema: suggestionCreateSchema,
      validationMessage: 'Invalid suggestion submission',
    });
    if (!parsed.ok) return parsed.response;

    const { env, data: input } = parsed;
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
