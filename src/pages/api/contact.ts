import type { APIRoute } from 'astro';
import { parsePublicSubmission } from '../../lib/server/api';
import { createInquiry } from '../../lib/server/repository';
import { internalErrorJson, json } from '../../lib/server/runtime';
import { formatInquiryTelegramHtml, sendTelegramNotification } from '../../lib/server/telegram';
import { contactCreateSchema } from '../../lib/server/validation';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const parsed = await parsePublicSubmission({
      request,
      locals,
      bucket: 'contact',
      rateLimit: { limit: 5, windowSeconds: 600 },
      rateLimitMessage: 'Too many requests. Please try again later.',
      schema: contactCreateSchema,
      validationMessage: 'Invalid contact submission',
    });
    if (!parsed.ok) return parsed.response;

    const { env, data: input } = parsed;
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
