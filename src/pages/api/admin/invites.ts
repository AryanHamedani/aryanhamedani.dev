import type { APIRoute } from 'astro';
import { requireAdminDb } from '../../../lib/server/api';
import { createInviteToken } from '../../../lib/server/repository';
import { errorJson, internalErrorJson, json, parseJsonBody } from '../../../lib/server/runtime';
import { generateOpaqueToken, sha256Hex } from '../../../lib/server/security';
import { adminInviteCreateSchema } from '../../../lib/server/validation';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const auth = await requireAdminDb(request, locals);
    if (!auth.ok) return auth.response;

    const parsedBody = await parseJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = adminInviteCreateSchema.safeParse(parsedBody.data);
    if (!validated.success) {
      return errorJson(
        400,
        'validation_error',
        'Invalid invite token request',
        validated.error.flatten().fieldErrors,
      );
    }

    const rawToken = generateOpaqueToken(24);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = validated.data.expiresInDays
      ? new Date(Date.now() + validated.data.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

    const record = await createInviteToken(auth.env.DB, {
      tokenHash,
      label: validated.data.label,
      maxUses: validated.data.maxUses,
      expiresAt,
    });

    return json(
      {
        ok: true,
        data: {
          id: record.id,
          label: record.label,
          maxUses: record.max_uses,
          expiresAt: record.expires_at,
          createdAt: record.created_at,
          token: rawToken,
          invitePath: `/notes/submit?token=${encodeURIComponent(rawToken)}`,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return internalErrorJson('admin:invites:POST', error);
  }
};
