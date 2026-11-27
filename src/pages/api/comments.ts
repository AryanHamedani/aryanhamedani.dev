import type { APIRoute } from 'astro';
import { parsePublicSubmission } from '../../lib/server/api';
import { createComment, listApprovedComments } from '../../lib/server/repository';
import { errorJson, getEnv, internalErrorJson, json } from '../../lib/server/runtime';
import {
  buildModerationKeyboard,
  formatCommentTelegramHtml,
  sendTelegramNotification,
} from '../../lib/server/telegram';
import { commentCreateSchema, slugSchema } from '../../lib/server/validation';

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  try {
    const env = await getEnv(locals);
    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

    const slugParam = url.searchParams.get('slug');
    const validatedSlug = slugSchema.safeParse(slugParam);
    if (!validatedSlug.success) {
      return errorJson(400, 'invalid_slug', 'Query parameter "slug" is required and must be a valid slug');
    }

    const comments = await listApprovedComments(env.DB, validatedSlug.data);
    return json(
      { ok: true, data: comments },
      { headers: { 'cache-control': 'public, max-age=60, stale-while-revalidate=300' } },
    );
  } catch (error) {
    return internalErrorJson('comments:GET', error);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const parsed = await parsePublicSubmission({
      request,
      locals,
      bucket: 'comments',
      rateLimit: { limit: 10, windowSeconds: 600 },
      rateLimitMessage: 'Too many comments submitted. Please try again later.',
      schema: commentCreateSchema,
      validationMessage: 'Invalid comment submission',
    });
    if (!parsed.ok) return parsed.response;

    const { env, data: input } = parsed;
    const record = await createComment(env.DB, {
      postSlug: input.postSlug,
      authorName: input.authorName,
      authorUrl: input.authorUrl,
      lang: input.lang,
      body: input.body,
    });

    await sendTelegramNotification(
      env,
      formatCommentTelegramHtml({
        postSlug: record.post_slug,
        authorName: record.author_name,
        authorUrl: record.author_url,
        lang: record.lang,
        body: record.body,
      }),
      buildModerationKeyboard('comments', record.id),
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
    return internalErrorJson('comments:POST', error);
  }
};
