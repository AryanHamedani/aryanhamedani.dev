import type { APIRoute } from 'astro';
import { requireAdminDb } from '../../../lib/server/api';
import { listModerationQueue } from '../../../lib/server/repository';
import { errorJson, internalErrorJson, json } from '../../../lib/server/runtime';
import { adminQueueQuerySchema } from '../../../lib/server/validation';

export const prerender = false;

export const GET: APIRoute = async ({ request, url, locals }) => {
  try {
    const auth = await requireAdminDb(request, locals);
    if (!auth.ok) return auth.response;

    const parsedQuery = adminQueueQuerySchema.safeParse({
      entity: url.searchParams.get('entity') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
    });

    if (!parsedQuery.success) {
      return errorJson(
        400,
        'validation_error',
        'Invalid queue query parameters',
        parsedQuery.error.flatten().fieldErrors,
      );
    }

    const queue = await listModerationQueue(auth.env.DB, parsedQuery.data);
    return json({ ok: true, data: queue });
  } catch (error) {
    return internalErrorJson('admin:queue:GET', error);
  }
};
