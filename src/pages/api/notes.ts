import type { APIRoute } from 'astro';
import { parsePublicSubmission } from '../../lib/server/api';
import {
  consumeInviteToken,
  createPeerNote,
  findValidInviteToken,
  listApprovedPeerNotes,
} from '../../lib/server/repository';
import { errorJson, getEnv, internalErrorJson, json } from '../../lib/server/runtime';
import { sha256Hex } from '../../lib/server/security';
import {
  buildModerationKeyboard,
  formatPeerNoteTelegramHtml,
  sendTelegramNotification,
} from '../../lib/server/telegram';
import { noteCreateSchema } from '../../lib/server/validation';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  try {
    const env = await getEnv(locals);
    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

    const notes = await listApprovedPeerNotes(env.DB);
    return json(
      { ok: true, data: notes },
      { headers: { 'cache-control': 'public, max-age=120, stale-while-revalidate=600' } },
    );
  } catch (error) {
    return internalErrorJson('notes:GET', error);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const parsed = await parsePublicSubmission({
      request,
      locals,
      bucket: 'notes',
      rateLimit: { limit: 5, windowSeconds: 600 },
      rateLimitMessage: 'Too many submissions. Please try again later.',
      schema: noteCreateSchema,
      validationMessage: 'Invalid peer note submission',
    });
    if (!parsed.ok) return parsed.response;

    const { env } = parsed;
    const { inviteToken, ...input } = parsed.data;

    let inviteTokenId: string | null = null;
    if (inviteToken) {
      const tokenHash = await sha256Hex(inviteToken);
      const matched = await findValidInviteToken(env.DB, tokenHash);
      if (!matched) {
        return errorJson(400, 'invalid_invite_token', 'Invite link is invalid, expired, or exhausted');
      }

      const consumed = await consumeInviteToken(env.DB, matched.id);
      if (!consumed) {
        return errorJson(409, 'invite_token_exhausted', 'Invite link has already been used');
      }
      inviteTokenId = matched.id;
    }

    const record = await createPeerNote(env.DB, {
      authorName: input.authorName,
      role: input.role,
      company: input.company,
      relationship: input.relationship,
      lang: input.lang,
      body: input.body,
      inviteTokenId,
    });

    await sendTelegramNotification(
      env,
      formatPeerNoteTelegramHtml({
        authorName: record.author_name,
        role: record.role,
        company: record.company,
        relationship: record.relationship,
        lang: record.lang,
        body: record.body,
        verifiedInvite: Boolean(record.invite_token_id),
      }),
      buildModerationKeyboard('peer_notes', record.id),
    );

    return json(
      {
        ok: true,
        data: {
          id: record.id,
          status: record.status,
          verifiedInvite: Boolean(record.invite_token_id),
          createdAt: record.created_at,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return internalErrorJson('notes:POST', error);
  }
};
