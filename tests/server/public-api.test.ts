import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePublicSubmission } from '../../src/lib/server/api';
import { createInviteToken } from '../../src/lib/server/repository';
import { getClientIp } from '../../src/lib/server/runtime';
import { sha256Hex } from '../../src/lib/server/security';
import { contactCreateSchema } from '../../src/lib/server/validation';
import { GET as commentsGet, POST as commentsPost } from '../../src/pages/api/comments';
import { POST as contactPost } from '../../src/pages/api/contact';
import { GET as notesGet, POST as notesPost } from '../../src/pages/api/notes';
import { GET as suggestionsGet, POST as suggestionsPost } from '../../src/pages/api/suggestions';
import { POST as telegramWebhookPost } from '../../src/pages/api/telegram/webhook';
import { createMockD1, createMockKV } from './mock-d1';

function stubTurnstileFetch(success: boolean, errorCodes: string[] = []) {
  const mockFetch = vi.fn(async (url: string | URL | Request) => {
    const target = String(url);
    if (target.includes('challenges.cloudflare.com/turnstile')) {
      return new Response(
        JSON.stringify(success ? { success: true } : { success: false, 'error-codes': errorCodes }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });
  vi.stubGlobal('fetch', mockFetch);
  return mockFetch;
}

describe('getClientIp (ArvanCloud CDN + Cloudflare Workers)', () => {
  it('uses ar-real-ip, then x-forwarded-for, then cf-connecting-ip when ARVAN_ORIGIN_SECRET matches', async () => {
    const env = { ARVAN_ORIGIN_SECRET: 'arvan-shared-secret-xyz' };

    const withArRealIp = new Request('https://aryanhamedani.dev/api/contact', {
      headers: {
        'x-origin-auth': 'arvan-shared-secret-xyz',
        'ar-real-ip': '198.51.100.42',
        'x-forwarded-for': '203.0.113.10, 10.0.0.1',
        'cf-connecting-ip': '185.143.232.1',
      },
    });
    expect(await getClientIp(withArRealIp, env)).toBe('198.51.100.42');

    const withXffOnly = new Request('https://aryanhamedani.dev/api/contact', {
      headers: {
        'x-origin-auth': 'arvan-shared-secret-xyz',
        'x-forwarded-for': '203.0.113.10, 185.143.232.1',
        'cf-connecting-ip': '185.143.232.1',
      },
    });
    expect(await getClientIp(withXffOnly, env)).toBe('203.0.113.10');

    const withInvalidArIp = new Request('https://aryanhamedani.dev/api/contact', {
      headers: {
        'x-origin-auth': 'arvan-shared-secret-xyz',
        'ar-real-ip': 'not an ip!',
        'x-forwarded-for': 'bad-hop, 2001:db8::1',
        'cf-connecting-ip': '185.143.232.1',
      },
    });
    expect(await getClientIp(withInvalidArIp, env)).toBe('2001:db8::1');

    const fallbackCf = new Request('https://aryanhamedani.dev/api/contact', {
      headers: {
        'x-origin-auth': 'arvan-shared-secret-xyz',
        'cf-connecting-ip': '185.143.232.1',
      },
    });
    expect(await getClientIp(fallbackCf, env)).toBe('185.143.232.1');
  });

  it('ignores spoofed ar-real-ip and x-forwarded-for when ARVAN_ORIGIN_SECRET is unset or mismatched', async () => {
    const spoofedHeaders = {
      'ar-real-ip': '198.51.100.99',
      'x-forwarded-for': '203.0.113.88',
      'cf-connecting-ip': '192.0.2.55',
    };

    const reqWithoutSecret = new Request('https://aryanhamedani.dev/api/contact', {
      headers: spoofedHeaders,
    });
    expect(await getClientIp(reqWithoutSecret, {})).toBe('192.0.2.55');

    const reqWrongSecret = new Request('https://aryanhamedani.dev/api/contact', {
      headers: {
        ...spoofedHeaders,
        'x-origin-auth': 'wrong-secret',
      },
    });
    expect(await getClientIp(reqWrongSecret, { ARVAN_ORIGIN_SECRET: 'real-secret' })).toBe(
      '192.0.2.55',
    );

    const reqMissingAuth = new Request('https://aryanhamedani.dev/api/contact', {
      headers: spoofedHeaders,
    });
    expect(await getClientIp(reqMissingAuth, { ARVAN_ORIGIN_SECRET: 'real-secret' })).toBe(
      '192.0.2.55',
    );

    const reqNoHeaders = new Request('https://aryanhamedani.dev/api/contact');
    expect(await getClientIp(reqNoHeaders, {})).toBe('unknown');
  });
});

describe('parsePublicSubmission', () => {
  let db: D1Database;
  let close: () => void;
  let kv: KVNamespace;

  beforeEach(() => {
    const mock = createMockD1();
    db = mock.db;
    close = mock.close;
    kv = createMockKV();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    close();
  });

  const validPayload = {
    intent: 'consulting',
    name: 'Sara',
    email: 'sara@example.com',
    company: 'Acme',
    message: 'Would love to discuss a backend architecture review.',
    turnstileToken: 'tok_valid',
  };

  it('returns 503 when DB binding is missing', async () => {
    const res = await parsePublicSubmission({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      }),
      locals: { __testEnv: { TURNSTILE_SECRET_KEY: 'secret' } },
      bucket: 'contact',
      rateLimit: { limit: 5, windowSeconds: 600 },
      rateLimitMessage: 'Slow down',
      schema: contactCreateSchema,
      validationMessage: 'Invalid',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(503);
  });

  it('enforces 429 rate limits per client IP', async () => {
    stubTurnstileFetch(true);
    const env = { DB: db, PULSE_CACHE: kv, TURNSTILE_SECRET_KEY: 'secret' };
    const makeReq = () =>
      new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.10' },
        body: JSON.stringify(validPayload),
      });

    const first = await parsePublicSubmission({
      request: makeReq(),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 1, windowSeconds: 600 },
      rateLimitMessage: 'Too many requests',
      schema: contactCreateSchema,
      validationMessage: 'Invalid',
    });
    expect(first.ok).toBe(true);

    const second = await parsePublicSubmission({
      request: makeReq(),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 1, windowSeconds: 600 },
      rateLimitMessage: 'Too many requests',
      schema: contactCreateSchema,
      validationMessage: 'Invalid',
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.response.status).toBe(429);
  });

  it('returns 400 on invalid JSON and 413 on oversized payloads', async () => {
    const env = { DB: db, PULSE_CACHE: kv, TURNSTILE_SECRET_KEY: 'secret' };

    const badJson = await parsePublicSubmission({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: '{not-valid-json',
      }),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 10, windowSeconds: 600 },
      rateLimitMessage: 'Rate limited',
      schema: contactCreateSchema,
      validationMessage: 'Invalid',
    });
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.response.status).toBe(400);

    const oversized = await parsePublicSubmission({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: JSON.stringify({ ...validPayload, message: 'x'.repeat(40_000) }),
      }),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 10, windowSeconds: 600 },
      rateLimitMessage: 'Rate limited',
      schema: contactCreateSchema,
      validationMessage: 'Invalid',
    });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.response.status).toBe(413);
  });

  it('returns 400 on schema validation failure and honeypot spam', async () => {
    const env = { DB: db, PULSE_CACHE: kv, TURNSTILE_SECRET_KEY: 'secret' };

    const invalid = await parsePublicSubmission({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: JSON.stringify({ ...validPayload, email: 'not-an-email' }),
      }),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 10, windowSeconds: 600 },
      rateLimitMessage: 'Rate limited',
      schema: contactCreateSchema,
      validationMessage: 'Invalid contact',
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.response.status).toBe(400);

    const honeypot = await parsePublicSubmission({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: JSON.stringify({ ...validPayload, website: 'https://spam.example' }),
      }),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 10, windowSeconds: 600 },
      rateLimitMessage: 'Rate limited',
      schema: contactCreateSchema,
      validationMessage: 'Invalid contact',
    });
    expect(honeypot.ok).toBe(false);
    if (!honeypot.ok) expect(honeypot.response.status).toBe(400);
  });

  it('fails closed with 403 when Turnstile verification fails and passes on success', async () => {
    stubTurnstileFetch(false, ['timeout-or-duplicate']);
    const env = { DB: db, PULSE_CACHE: kv, TURNSTILE_SECRET_KEY: 'secret' };

    const failed = await parsePublicSubmission({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      }),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 10, windowSeconds: 600 },
      rateLimitMessage: 'Rate limited',
      schema: contactCreateSchema,
      validationMessage: 'Invalid contact',
    });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.response.status).toBe(403);
      const body = (await failed.response.json()) as { error: { code: string } };
      expect(body.error.code).toBe('turnstile_failed');
    }

    stubTurnstileFetch(true);
    const passed = await parsePublicSubmission({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      }),
      locals: { __testEnv: env },
      bucket: 'contact',
      rateLimit: { limit: 10, windowSeconds: 600 },
      rateLimitMessage: 'Rate limited',
      schema: contactCreateSchema,
      validationMessage: 'Invalid contact',
    });
    expect(passed.ok).toBe(true);
    if (passed.ok) {
      expect(passed.data.name).toBe('Sara');
      expect('turnstileToken' in passed.data).toBe(false);
      expect('website' in passed.data).toBe(false);
    }
  });
});

describe('Public POST endpoints and invite-token flows', () => {
  let db: D1Database;
  let close: () => void;
  let kv: KVNamespace;

  beforeEach(() => {
    const mock = createMockD1();
    db = mock.db;
    close = mock.close;
    kv = createMockKV();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    close();
  });

  it('handles POST /api/notes invite-token valid, invalid/expired, and exhausted (400 & 409) flows', async () => {
    stubTurnstileFetch(true);
    const env = { DB: db, PULSE_CACHE: kv, TURNSTILE_SECRET_KEY: 'secret' };
    const baseNote = {
      authorName: 'Reza',
      role: 'Staff Engineer',
      company: 'Idekavan',
      relationship: 'Worked together on core platform',
      lang: 'en',
      body: 'Aryan led the MongoDB to PostgreSQL migration with zero unplanned downtime.',
      turnstileToken: 'tok_ok',
    };

    // Valid invite token -> 201 verifiedInvite: true
    const validRawToken = 'inv_valid_token_123456';
    await createInviteToken(db, {
      tokenHash: await sha256Hex(validRawToken),
      label: 'Single-use invite',
      maxUses: 1,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    const validRes = await notesPost({
      request: new Request('https://aryanhamedani.dev/api/notes', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.1' },
        body: JSON.stringify({ ...baseNote, inviteToken: validRawToken }),
      }),
      locals: { __testEnv: env },
    } as never);
    expect(validRes.status).toBe(201);
    const validJson = (await validRes.json()) as {
      ok: boolean;
      data: { status: string; verifiedInvite: boolean };
    };
    expect(validJson.ok).toBe(true);
    expect(validJson.data.verifiedInvite).toBe(true);
    expect(validJson.data.status).toBe('pending');

    // Reusing the now-exhausted token -> 400 invalid_invite_token
    const reusedRes = await notesPost({
      request: new Request('https://aryanhamedani.dev/api/notes', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.2' },
        body: JSON.stringify({ ...baseNote, inviteToken: validRawToken }),
      }),
      locals: { __testEnv: env },
    } as never);
    expect(reusedRes.status).toBe(400);

    // Expired invite token -> 400 invalid_invite_token
    const expiredRawToken = 'inv_expired_token_123456';
    await createInviteToken(db, {
      tokenHash: await sha256Hex(expiredRawToken),
      label: 'Expired invite',
      maxUses: 5,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const expiredRes = await notesPost({
      request: new Request('https://aryanhamedani.dev/api/notes', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.3' },
        body: JSON.stringify({ ...baseNote, inviteToken: expiredRawToken }),
      }),
      locals: { __testEnv: env },
    } as never);
    expect(expiredRes.status).toBe(400);

    // Concurrent race where consumeInviteToken updates 0 rows -> 409 invite_token_exhausted
    const racedRawToken = 'inv_raced_token_123456';
    await createInviteToken(db, {
      tokenHash: await sha256Hex(racedRawToken),
      label: 'Raced invite',
      maxUses: 1,
      expiresAt: null,
    });
    const racingDb = {
      ...db,
      prepare(sql: string) {
        const stmt = db.prepare(sql);
        if (sql.includes('UPDATE invite_tokens')) {
          return {
            bind: () => ({
              run: async () => ({ success: true, results: [], meta: { changes: 0 } }),
            }),
          } as unknown as D1PreparedStatement;
        }
        return stmt;
      },
    } as unknown as D1Database;

    const racedRes = await notesPost({
      request: new Request('https://aryanhamedani.dev/api/notes', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.4' },
        body: JSON.stringify({ ...baseNote, inviteToken: racedRawToken }),
      }),
      locals: { __testEnv: { ...env, DB: racingDb } },
    } as never);
    expect(racedRes.status).toBe(409);
    const racedJson = (await racedRes.json()) as { error: { code: string } };
    expect(racedJson.error.code).toBe('invite_token_exhausted');
  });

  it('exercises POST /api/contact, /api/comments, /api/suggestions and no-store GET headers', async () => {
    stubTurnstileFetch(true);
    const env = { DB: db, PULSE_CACHE: kv, TURNSTILE_SECRET_KEY: 'secret' };

    const contactRes = await contactPost({
      request: new Request('https://aryanhamedani.dev/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          intent: 'hiring',
          name: 'Alex',
          email: 'alex@company.dev',
          message: 'Interested in discussing a Principal Engineer role.',
          turnstileToken: 'tok_ok',
        }),
      }),
      locals: { __testEnv: env },
    } as never);
    expect(contactRes.status).toBe(201);

    const commentRes = await commentsPost({
      request: new Request('https://aryanhamedani.dev/api/comments', {
        method: 'POST',
        body: JSON.stringify({
          postSlug: 'dual-write-cutover',
          authorName: 'Ali',
          lang: 'en',
          body: 'Great breakdown of dual-write parity checks!',
          turnstileToken: 'tok_ok',
        }),
      }),
      locals: { __testEnv: env },
    } as never);
    expect(commentRes.status).toBe(201);

    const suggestionRes = await suggestionsPost({
      request: new Request('https://aryanhamedani.dev/api/suggestions', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'ama',
          authorName: null,
          lang: 'en',
          body: 'How do you handle Celery dead-letter queues?',
          isPublic: true,
          turnstileToken: 'tok_ok',
        }),
      }),
      locals: { __testEnv: env },
    } as never);
    expect(suggestionRes.status).toBe(201);

    // Public GET endpoints must return Cache-Control: no-store
    const commentsList = await commentsGet({
      url: new URL('https://aryanhamedani.dev/api/comments?slug=dual-write-cutover'),
      locals: { __testEnv: env },
    } as never);
    expect(commentsList.headers.get('cache-control')).toBe('no-store');

    const notesList = await notesGet({
      locals: { __testEnv: env },
    } as never);
    expect(notesList.headers.get('cache-control')).toBe('no-store');

    const suggestionsList = await suggestionsGet({
      locals: { __testEnv: env },
    } as never);
    expect(suggestionsList.headers.get('cache-control')).toBe('no-store');
  });

  it('rejects Telegram webhook callbacks from unauthorized chats when TELEGRAM_CHAT_ID is set', async () => {
    const env = {
      DB: db,
      TELEGRAM_WEBHOOK_SECRET: 'hook_secret_123',
      TELEGRAM_CHAT_ID: '999999',
    };

    const wrongChatRes = await telegramWebhookPost({
      request: new Request('https://aryanhamedani.dev/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-telegram-bot-api-secret-token': 'hook_secret_123',
        },
        body: JSON.stringify({
          callback_query: {
            id: 'cb_1',
            data: 'mod:comments:123:approved',
            message: { message_id: 1, chat: { id: 111111 } },
          },
        }),
      }),
      locals: { __testEnv: env },
    } as never);
    expect(wrongChatRes.status).toBe(403);
    const wrongChatJson = (await wrongChatRes.json()) as { error: { code: string } };
    expect(wrongChatJson.error.code).toBe('forbidden_chat');
  });
});
