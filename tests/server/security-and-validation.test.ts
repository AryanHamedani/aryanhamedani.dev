import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  generateOpaqueToken,
  isSafeHttpUrl,
  sanitizePlainText,
  sha256Hex,
  timingSafeEqual,
  verifyAdminRequest,
} from '../../src/lib/server/security';
import {
  adminInviteCreateSchema,
  adminModerateSchema,
  commentCreateSchema,
  contactCreateSchema,
  noteCreateSchema,
  suggestionCreateSchema,
} from '../../src/lib/server/validation';

describe('security primitives', () => {
  it('performs constant-time comparison and rejects empty values', async () => {
    expect(await timingSafeEqual('super-secret-token', 'super-secret-token')).toBe(true);
    expect(await timingSafeEqual('super-secret-token', 'super-secret-tokeN')).toBe(false);
    expect(await timingSafeEqual('short', 'much-longer-secret')).toBe(false);
    expect(await timingSafeEqual('', '')).toBe(false);
  });

  it('escapes HTML entities and strips unsafe control characters', () => {
    expect(escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;',
    );
    expect(sanitizePlainText('  hello\u0000\u0007\r\nworld  ')).toBe('hello\nworld');
  });

  it('allows only http and https URLs', () => {
    expect(isSafeHttpUrl('https://aryanhamedani.dev')).toBe(true);
    expect(isSafeHttpUrl('http://example.com/path?a=1')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('not-a-url')).toBe(false);
  });

  it('hashes tokens deterministically and generates unique opaque tokens', async () => {
    const a = generateOpaqueToken(24);
    const b = generateOpaqueToken(24);
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('verifies admin Bearer header fail-closed and rejects cookie fallback', async () => {
    const env = { ADMIN_TOKEN: 'correct-horse-battery-staple' };

    const bearerReq = new Request('https://aryanhamedani.dev/api/admin/queue', {
      headers: { Authorization: 'Bearer correct-horse-battery-staple' },
    });
    expect(await verifyAdminRequest(bearerReq, env)).toBe(true);

    const cookieReq = new Request('https://aryanhamedani.dev/api/admin/queue', {
      headers: { Cookie: 'theme=dark; admin_token=correct-horse-battery-staple' },
    });
    expect(await verifyAdminRequest(cookieReq, env)).toBe(false);

    const wrongReq = new Request('https://aryanhamedani.dev/api/admin/queue', {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    expect(await verifyAdminRequest(wrongReq, env)).toBe(false);

    expect(await verifyAdminRequest(bearerReq, { ADMIN_TOKEN: '' })).toBe(false);
    expect(await verifyAdminRequest(bearerReq, {})).toBe(false);
  });
});

describe('zod validation schemas', () => {
  it('validates contact submissions and rejects honeypot spam', () => {
    const ok = contactCreateSchema.safeParse({
      intent: 'consulting',
      name: '  Sara  ',
      email: 'sara@example.com',
      company: 'Acme',
      message: 'We would love to discuss a backend architecture review.',
      turnstileToken: 'tok_123',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.name).toBe('Sara');
    }

    const spam = contactCreateSchema.safeParse({
      intent: 'hi',
      name: 'Bot',
      email: 'bot@example.com',
      message: 'Buy cheap links right now please!',
      turnstileToken: 'tok_123',
      website: 'https://spam.example',
    });
    expect(spam.success).toBe(false);
  });

  it('rejects javascript: URLs and bad slugs in comments', () => {
    const badUrl = commentCreateSchema.safeParse({
      postSlug: 'dual-write-cutover',
      authorName: 'Ali',
      authorUrl: 'javascript:alert(1)',
      lang: 'fa',
      body: 'مطلب خیلی مفیدی بود!',
      turnstileToken: 'tok_123',
    });
    expect(badUrl.success).toBe(false);

    const badSlug = commentCreateSchema.safeParse({
      postSlug: '../etc/passwd',
      authorName: 'Ali',
      body: 'Valid comment body',
      turnstileToken: 'tok_123',
    });
    expect(badSlug.success).toBe(false);
  });

  it('validates peer notes, suggestions, and admin schemas', () => {
    expect(
      noteCreateSchema.safeParse({
        authorName: 'Reza',
        role: 'Staff Engineer',
        company: 'Idekavan',
        relationship: 'Worked together on core platform',
        lang: 'en',
        body: 'Aryan led the MongoDB to PostgreSQL migration with zero unplanned downtime.',
        inviteToken: 'inv_abc123',
        turnstileToken: 'tok_123',
      }).success,
    ).toBe(true);

    expect(
      suggestionCreateSchema.safeParse({
        kind: 'ama',
        authorName: null,
        lang: 'en',
        body: 'How did you validate data parity during dual-write?',
        isPublic: true,
        turnstileToken: 'tok_123',
      }).success,
    ).toBe(true);

    expect(
      adminModerateSchema.safeParse({
        entity: 'suggestions',
        id: 'sug-1',
        status: 'approved',
        answer: 'We ran continuous shadow-read parity checks before cutover.',
        isPublic: true,
      }).success,
    ).toBe(true);

    expect(
      adminInviteCreateSchema.safeParse({
        label: 'Idekavan Team Batch',
        maxUses: 5,
        expiresInDays: 30,
      }).success,
    ).toBe(true);
  });
});
