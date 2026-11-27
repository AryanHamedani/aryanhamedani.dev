import type { APIRoute } from 'astro';
import { requireAdminDb } from '../../../lib/server/api';
import { moderateItem } from '../../../lib/server/repository';
import { errorJson, internalErrorJson, json, parseJsonBody } from '../../../lib/server/runtime';
import { adminModerateSchema } from '../../../lib/server/validation';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const auth = await requireAdminDb(request, locals);
    if (!auth.ok) return auth.response;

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

    const updated = await moderateItem(auth.env.DB, validated.data);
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
