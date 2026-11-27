import { describe, expect, it, vi } from 'vitest';
import { verifyTurnstile } from '../../src/lib/server/turnstile';

describe('verifyTurnstile (fail-closed)', () => {
  it('fails closed when secret key is missing', async () => {
    const res = await verifyTurnstile('tok_valid', { TURNSTILE_SECRET_KEY: '' });
    expect(res.ok).toBe(false);
    expect(res.errorCodes).toContain('missing-secret-key');
  });

  it('fails closed when token is missing', async () => {
    const res = await verifyTurnstile('   ', { TURNSTILE_SECRET_KEY: 'secret' });
    expect(res.ok).toBe(false);
    expect(res.errorCodes).toContain('missing-input-response');
  });

  it('returns ok: true when Cloudflare siteverify succeeds', async () => {
    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = String(init?.body ?? '');
      expect(body).toContain('secret=secret-key');
      expect(body).toContain('response=client-token');
      expect(body).toContain('remoteip=203.0.113.10');
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });

    const res = await verifyTurnstile(
      'client-token',
      { TURNSTILE_SECRET_KEY: 'secret-key' },
      '203.0.113.10',
      mockFetch as unknown as typeof fetch,
    );
    expect(res).toEqual({ ok: true, errorCodes: [] });
  });

  it('fails closed on HTTP 500, invalid JSON, or network error', async () => {
    const httpErrFetch = vi.fn(async () => new Response('error', { status: 500 }));
    expect(
      (
        await verifyTurnstile(
          'tok',
          { TURNSTILE_SECRET_KEY: 'secret' },
          null,
          httpErrFetch as unknown as typeof fetch,
        )
      ).ok,
    ).toBe(false);

    const netErrFetch = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(
      (
        await verifyTurnstile(
          'tok',
          { TURNSTILE_SECRET_KEY: 'secret' },
          null,
          netErrFetch as unknown as typeof fetch,
        )
      ).ok,
    ).toBe(false);

    const rejectedFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] }), {
          status: 200,
        }),
    );
    const rejected = await verifyTurnstile(
      'tok',
      { TURNSTILE_SECRET_KEY: 'secret' },
      null,
      rejectedFetch as unknown as typeof fetch,
    );
    expect(rejected).toEqual({ ok: false, errorCodes: ['timeout-or-duplicate'] });
  });
});
