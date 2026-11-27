import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getGitHubPulse } from '../../src/lib/server/pulse';
import { checkRateLimit } from '../../src/lib/server/rate-limit';
import {
  consumeInviteToken,
  createComment,
  createInquiry,
  createInviteToken,
  createPeerNote,
  createSuggestion,
  findValidInviteToken,
  listApprovedComments,
  listApprovedPeerNotes,
  listApprovedPublicSuggestions,
  listModerationQueue,
  moderateItem,
} from '../../src/lib/server/repository';
import { sha256Hex } from '../../src/lib/server/security';
import {
  buildModerationKeyboard,
  formatCommentTelegramHtml,
  parseModerationCallback,
  verifyTelegramWebhookSecret,
} from '../../src/lib/server/telegram';
import { POST as adminInvitesPost } from '../../src/pages/api/admin/invites';
import { POST as adminModeratePost } from '../../src/pages/api/admin/moderate';
import { GET as adminQueueGet } from '../../src/pages/api/admin/queue';
import { GET as commentsGet } from '../../src/pages/api/comments';
import { GET as notesGet } from '../../src/pages/api/notes';
import { GET as suggestionsGet } from '../../src/pages/api/suggestions';
import { POST as telegramWebhookPost } from '../../src/pages/api/telegram/webhook';
import { createMockD1, createMockKV } from './mock-d1';

describe('D1 repository operations (real SQLite schema)', () => {
  let db: D1Database;
  let close: () => void;

  beforeEach(() => {
    const mock = createMockD1();
    db = mock.db;
    close = mock.close;
  });

  afterEach(() => {
    close();
  });

  it('stores inquiries, comments, peer notes, and suggestions and filters public reads', async () => {
    const inquiry = await createInquiry(db, {
      intent: 'hiring',
      name: 'Alex',
      email: 'alex@company.dev',
      company: 'Company',
      message: 'Interested in discussing a Principal Backend role.',
    });
    expect(inquiry.status).toBe('new');

    const comment = await createComment(db, {
      postSlug: 'ddd-brownfield',
      authorName: 'Mina',
      authorUrl: 'https://mina.dev',
      lang: 'fa',
      body: 'تجربه خیلی جذابی بود.',
    });
    expect(await listApprovedComments(db, 'ddd-brownfield')).toHaveLength(0);

    await moderateItem(db, { entity: 'comments', id: comment.id, status: 'approved' });
    const approvedComments = await listApprovedComments(db, 'ddd-brownfield');
    expect(approvedComments).toHaveLength(1);
    expect(approvedComments[0].authorName).toBe('Mina');

    const suggestionPrivate = await createSuggestion(db, {
      kind: 'feedback',
      authorName: null,
      lang: 'en',
      body: 'Private feedback note',
      isPublic: false,
    });
    const suggestionPublic = await createSuggestion(db, {
      kind: 'ama',
      authorName: 'Omid',
      lang: 'en',
      body: 'What is your favorite profiling tool in Go?',
      isPublic: true,
    });

    await moderateItem(db, {
      entity: 'suggestions',
      id: suggestionPrivate.id,
      status: 'approved',
    });
    await moderateItem(db, {
      entity: 'suggestions',
      id: suggestionPublic.id,
      status: 'approved',
      answer: 'pprof + continuous CPU flamegraphs.',
    });

    const publicSuggestions = await listApprovedPublicSuggestions(db);
    expect(publicSuggestions).toHaveLength(1);
    expect(publicSuggestions[0].answer).toBe('pprof + continuous CPU flamegraphs.');

    const queue = await listModerationQueue(db, { limit: 20 });
    expect(queue.inquiries).toHaveLength(1);
    expect(queue.comments).toHaveLength(1);
    expect(queue.suggestions).toHaveLength(2);
  });

  it('enforces invite token max_uses atomically and respects expiration', async () => {
    const tokenHash = await sha256Hex('invite-secret-1');
    const invite = await createInviteToken(db, {
      tokenHash,
      label: 'Single-use invite',
      maxUses: 1,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    const found = await findValidInviteToken(db, tokenHash);
    expect(found?.id).toBe(invite.id);

    expect(await consumeInviteToken(db, invite.id)).toBe(true);
    // Second consumption must fail because uses_count === max_uses
    expect(await consumeInviteToken(db, invite.id)).toBe(false);
    expect(await findValidInviteToken(db, tokenHash)).toBeNull();

    const note = await createPeerNote(db, {
      authorName: 'Kian',
      role: 'Tech Lead',
      company: 'Dobare',
      relationship: 'Peer',
      lang: 'en',
      body: 'Great partner on critical production migrations.',
      inviteTokenId: invite.id,
    });
    await moderateItem(db, { entity: 'peer_notes', id: note.id, status: 'approved' });
    const approvedNotes = await listApprovedPeerNotes(db);
    expect(approvedNotes).toHaveLength(1);
    expect(approvedNotes[0].verifiedInvite).toBe(true);

    // Expired token is never valid
    const expiredHash = await sha256Hex('expired-token');
    await createInviteToken(db, {
      tokenHash: expiredHash,
      label: 'Expired',
      maxUses: 5,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(await findValidInviteToken(db, expiredHash)).toBeNull();
  });

  it('auto-bootstraps schema on an unmigrated D1 database and returns structured 500 JSON on unexpected DB failures', async () => {
    const unmigrated = createMockD1({ applyMigrations: false });
    try {
      const env = { DB: unmigrated.db };

      const [notesRes, suggestionsRes, commentsRes] = await Promise.all([
        notesGet({ locals: { __testEnv: env } } as never),
        suggestionsGet({ locals: { __testEnv: env } } as never),
        commentsGet({
          url: new URL('https://aryanhamedani.dev/api/comments?slug=dual-write-migrations-without-downtime'),
          locals: { __testEnv: env },
        } as never),
      ]);

      expect(notesRes.status).toBe(200);
      expect(await notesRes.json()).toEqual({ ok: true, data: [] });

      expect(suggestionsRes.status).toBe(200);
      expect(await suggestionsRes.json()).toEqual({ ok: true, data: [] });

      expect(commentsRes.status).toBe(200);
      expect(await commentsRes.json()).toEqual({ ok: true, data: [] });

      // Subsequent writes work immediately after lazy bootstrap
      const created = await createInquiry(unmigrated.db, {
        intent: 'hi',
        name: 'Aryan',
        email: 'aryn.hmd@gmail.com',
        company: null,
        message: 'Testing lazy schema bootstrap.',
      });
      expect(created.status).toBe('new');
    } finally {
      unmigrated.close();
    }

    // Non-missing-table DB errors return structured JSON 500 rather than throwing HTML
    const brokenDb = {
      prepare() {
        throw new Error('SQLITE_BUSY: database is locked');
      },
    } as unknown as D1Database;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const errRes = await notesGet({ locals: { __testEnv: { DB: brokenDb } } } as never);
      expect(errRes.status).toBe(500);
      expect(errRes.headers.get('content-type')).toContain('application/json');
      expect(await errRes.json()).toEqual({
        ok: false,
        error: {
          code: 'internal_error',
          message: 'An unexpected server error occurred',
        },
      });
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe('Telegram moderation & API route handlers', () => {
  let db: D1Database;
  let close: () => void;

  beforeEach(() => {
    const mock = createMockD1();
    db = mock.db;
    close = mock.close;
  });

  afterEach(() => {
    close();
  });

  it('keeps callback_data under 64 bytes and escapes HTML in notifications', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    const kb = buildModerationKeyboard('comments', uuid);
    const approveData = kb.inline_keyboard[0][0].callback_data;
    expect(approveData.length).toBeLessThanOrEqual(64);
    expect(parseModerationCallback(approveData)).toEqual({
      action: 'approve',
      status: 'approved',
      entity: 'comments',
      id: uuid,
    });
    expect(parseModerationCallback('mod:x:c:123')).toBeNull();

    const html = formatCommentTelegramHtml({
      postSlug: 'test-post',
      authorName: '<b>Evil</b>',
      authorUrl: null,
      lang: 'en',
      body: '<script>alert(1)</script>',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('verifies Telegram webhook secret and approves pending comment in D1', async () => {
    const comment = await createComment(db, {
      postSlug: 'k8s-cost',
      authorName: 'Nima',
      authorUrl: null,
      lang: 'en',
      body: 'Clean breakdown of cluster costs.',
    });

    const env = {
      DB: db,
      TELEGRAM_WEBHOOK_SECRET: 'whsec_test_123456',
      ADMIN_TOKEN: 'admin_test_token_123456',
    };

    const badReq = new Request('https://aryanhamedani.dev/api/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong' },
      body: JSON.stringify({}),
    });
    expect(await verifyTelegramWebhookSecret(badReq, env)).toBe(false);
    const badRes = await telegramWebhookPost({
      request: badReq,
      locals: { runtime: { env } },
    } as never);
    expect(badRes.status).toBe(401);

    const goodReq = new Request('https://aryanhamedani.dev/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-telegram-bot-api-secret-token': 'whsec_test_123456',
      },
      body: JSON.stringify({
        callback_query: {
          id: 'cbq_1',
          data: `mod:a:c:${comment.id}`,
        },
      }),
    });
    const goodRes = await telegramWebhookPost({
      request: goodReq,
      locals: { runtime: { env } },
    } as never);
    expect(goodRes.status).toBe(200);

    const getRes = await commentsGet({
      url: new URL('https://aryanhamedani.dev/api/comments?slug=k8s-cost'),
      locals: { runtime: { env } },
    } as never);
    const body = (await getRes.json()) as { ok: boolean; data: Array<{ id: string }> };
    expect(body.ok).toBe(true);
    expect(body.data.map((c) => c.id)).toEqual([comment.id]);
  });

  it('protects admin endpoints and mints + moderates via admin API', async () => {
    const env = {
      DB: db,
      ADMIN_TOKEN: 'admin_secret_987654321',
    };

    const unauthRes = await adminQueueGet({
      request: new Request('https://aryanhamedani.dev/api/admin/queue'),
      url: new URL('https://aryanhamedani.dev/api/admin/queue'),
      locals: { runtime: { env } },
    } as never);
    expect(unauthRes.status).toBe(401);

    const inviteRes = await adminInvitesPost({
      request: new Request('https://aryanhamedani.dev/api/admin/invites', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer admin_secret_987654321',
        },
        body: JSON.stringify({ label: 'Manager invite', maxUses: 2, expiresInDays: 14 }),
      }),
      locals: { runtime: { env } },
    } as never);
    expect(inviteRes.status).toBe(201);
    const inviteJson = (await inviteRes.json()) as {
      ok: boolean;
      data: { token: string; invitePath: string };
    };
    expect(inviteJson.data.token.length).toBeGreaterThan(20);
    expect(inviteJson.data.invitePath).toContain('/notes/submit?token=');

    const suggestion = await createSuggestion(db, {
      kind: 'topic',
      authorName: 'Guest',
      lang: 'en',
      body: 'Write about Kafka consumer idempotency!',
      isPublic: true,
    });

    const cookieDeniedRes = await adminModeratePost({
      request: new Request('https://aryanhamedani.dev/api/admin/moderate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Cookie: 'admin_token=admin_secret_987654321',
        },
        body: JSON.stringify({
          entity: 'suggestions',
          id: suggestion.id,
          status: 'approved',
        }),
      }),
      locals: { runtime: { env } },
    } as never);
    expect(cookieDeniedRes.status).toBe(401);

    const modRes = await adminModeratePost({
      request: new Request('https://aryanhamedani.dev/api/admin/moderate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer admin_secret_987654321',
        },
        body: JSON.stringify({
          entity: 'suggestions',
          id: suggestion.id,
          status: 'approved',
          answer: 'Great topic — added to my writing queue.',
        }),
      }),
      locals: { runtime: { env } },
    } as never);
    expect(modRes.status).toBe(200);
  });
});

describe('GitHub Pulse caching and KV rate limiter', () => {
  it('fetches live data, serves fresh cache, and falls back to stale cache when offline', async () => {
    const kv = createMockKV();
    const liveFetch = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.includes('/repos')) {
        return new Response(
          JSON.stringify([
            {
              name: 'django-signet',
              full_name: 'AryanHamedani/django-signet',
              description: 'Django library',
              html_url: 'https://github.com/AryanHamedani/django-signet',
              language: 'Python',
              stargazers_count: 12,
              forks_count: 1,
              pushed_at: '2026-11-01T00:00:00Z',
              fork: false,
            },
            {
              name: 'some-fork',
              full_name: 'AryanHamedani/some-fork',
              description: 'Forked repo',
              html_url: 'https://github.com/AryanHamedani/some-fork',
              language: 'Python',
              stargazers_count: 0,
              forks_count: 0,
              pushed_at: '2026-11-01T00:00:00Z',
              fork: true,
            },
          ]),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify([
          {
            id: 'evt1',
            type: 'PushEvent',
            repo: { name: 'AryanHamedani/django-signet' },
            created_at: '2026-11-01T00:00:00Z',
            payload: { commits: [{ message: 'feat: release' }] },
          },
        ]),
        { status: 200 },
      );
    });

    const env = { PULSE_CACHE: kv, GITHUB_USERNAME: 'AryanHamedani' };
    const live = await getGitHubPulse(env, liveFetch as unknown as typeof fetch);
    expect(live.source).toBe('live');
    expect(live.repos).toHaveLength(1); // fork filtered out

    const cached = await getGitHubPulse(env, liveFetch as unknown as typeof fetch);
    expect(cached.source).toBe('cache');
    expect(liveFetch).toHaveBeenCalledTimes(2); // not called again

    // Clear fresh key to simulate expiry, then fail GitHub API -> stale cache fallback
    await kv.delete('github:pulse:fresh:aryanhamedani');
    const failingFetch = vi.fn(async () => new Response('rate limited', { status: 403 }));
    const stale = await getGitHubPulse(env, failingFetch as unknown as typeof fetch);
    expect(stale.source).toBe('stale-cache');
    expect(stale.stale).toBe(true);
    expect(stale.repos).toHaveLength(1);

    // Offline with empty KV -> clean fallback
    const emptyFallback = await getGitHubPulse(
      { PULSE_CACHE: createMockKV(), GITHUB_USERNAME: 'AryanHamedani' },
      failingFetch as unknown as typeof fetch,
    );
    expect(emptyFallback.source).toBe('fallback');
    expect(emptyFallback.repos).toEqual([]);
  });

  it('enforces fixed-window KV rate limits', async () => {
    const kv = createMockKV();
    const now = 1_700_000_000_000;
    expect((await checkRateLimit(kv, 'ip:1.2.3.4', { limit: 2, windowSeconds: 60 }, now)).allowed).toBe(true);
    expect((await checkRateLimit(kv, 'ip:1.2.3.4', { limit: 2, windowSeconds: 60 }, now)).allowed).toBe(true);
    expect((await checkRateLimit(kv, 'ip:1.2.3.4', { limit: 2, windowSeconds: 60 }, now)).allowed).toBe(false);
  });
});
