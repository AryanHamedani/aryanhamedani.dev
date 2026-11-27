import type { APIRoute } from 'astro';
import { moderateItem } from '../../../lib/server/repository';
import {
  errorJson,
  getEnv,
  internalErrorJson,
  json,
  parseJsonBody,
} from '../../../lib/server/runtime';
import { verifyAdminRequest } from '../../../lib/server/security';
import { adminModerateSchema } from '../../../lib/server/validation';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const env = await getEnv(locals);

    const authorized = await verifyAdminRequest(request, env);
    if (!authorized) {
      return errorJson(401, 'unauthorized', 'Admin authentication required');
    }

    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

    const parsedBody = await parseJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = adminModerateSchema.safeParse(parsedBody.data);
    if (!validated.success) {
      return errorJson(
        400,
        'validation_error',
        'Invalid moderation payload',
        validated.error.flatten().fieldErrors,
      );
    }

    const updated = await moderateItem(env.DB, validated.data);
    if (!updated) {
      return errorJson(404, 'not_found', 'Target moderation item was not found');
    }

    return json({
      ok: true,
      data: {
        entity: validated.data.entity,
        id: validated.data.id,
        status: validated.data.status,
      },
    });
  } catch (error) {
    return internalErrorJson('admin:moderate:POST', error);
  }
};
