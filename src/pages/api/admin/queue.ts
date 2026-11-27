import type { APIRoute } from 'astro';
import { listModerationQueue } from '../../../lib/server/repository';
import { errorJson, getEnv, internalErrorJson, json } from '../../../lib/server/runtime';
import { verifyAdminRequest } from '../../../lib/server/security';
import { adminQueueQuerySchema } from '../../../lib/server/validation';

export const prerender = false;

export const GET: APIRoute = async ({ request, url, locals }) => {
  try {
    const env = await getEnv(locals);

    const authorized = await verifyAdminRequest(request, env);
    if (!authorized) {
      return errorJson(401, 'unauthorized', 'Admin authentication required');
    }

    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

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

    const queue = await listModerationQueue(env.DB, parsedQuery.data);
    return json({ ok: true, data: queue });
  } catch (error) {
    return internalErrorJson('admin:queue:GET', error);
  }
};
