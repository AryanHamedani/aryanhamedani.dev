import type { APIRoute } from 'astro';
import { checkRateLimit } from '../../lib/server/rate-limit';
import { createInquiry } from '../../lib/server/repository';
import {
  errorJson,
  getClientIp,
  getEnv,
  internalErrorJson,
  json,
  parseJsonBody,
} from '../../lib/server/runtime';
import { formatInquiryTelegramHtml, sendTelegramNotification } from '../../lib/server/telegram';
import { verifyTurnstile } from '../../lib/server/turnstile';
import { contactCreateSchema } from '../../lib/server/validation';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const env = await getEnv(locals);
    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

    const clientIp = getClientIp(request);
    const rate = await checkRateLimit(env.PULSE_CACHE, `contact:${clientIp}`, {
      limit: 5,
      windowSeconds: 600,
    });
    if (!rate.allowed) {
      return errorJson(429, 'rate_limited', 'Too many requests. Please try again later.');
    }

    const parsedBody = await parseJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = contactCreateSchema.safeParse(parsedBody.data);
    if (!validated.success) {
      return errorJson(
        400,
        'validation_error',
        'Invalid contact submission',
        validated.error.flatten().fieldErrors,
      );
    }

    const { turnstileToken, website: _honeypot, ...input } = validated.data;
    const turnstile = await verifyTurnstile(turnstileToken, env, clientIp);
    if (!turnstile.ok) {
      return errorJson(403, 'turnstile_failed', 'Human verification failed', turnstile.errorCodes);
    }

    const record = await createInquiry(env.DB, {
      intent: input.intent,
      name: input.name,
      email: input.email,
      company: input.company,
      message: input.message,
    });

    await sendTelegramNotification(
      env,
      formatInquiryTelegramHtml({
        intent: record.intent,
        name: record.name,
        email: record.email,
        company: record.company,
        message: record.message,
      }),
    );

    return json(
      {
        ok: true,
        data: {
          id: record.id,
          status: record.status,
          createdAt: record.created_at,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return internalErrorJson('contact:POST', error);
  }
};
