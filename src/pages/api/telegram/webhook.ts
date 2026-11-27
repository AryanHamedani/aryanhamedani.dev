import type { APIRoute } from 'astro';
import { moderateItem } from '../../../lib/server/repository';
import {
  errorJson,
  getEnv,
  internalErrorJson,
  json,
  parseJsonBody,
} from '../../../lib/server/runtime';
import {
  answerTelegramCallback,
  clearTelegramInlineKeyboard,
  parseModerationCallback,
  verifyTelegramWebhookSecret,
} from '../../../lib/server/telegram';

export const prerender = false;

interface TelegramUpdate {
  callback_query?: {
    id: string;
    data?: string;
    message?: {
      message_id: number;
      chat: { id: number | string };
    };
  };
}

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const env = await getEnv(locals);

    const secretOk = await verifyTelegramWebhookSecret(request, env);
    if (!secretOk) {
      return errorJson(401, 'unauthorized', 'Invalid webhook secret');
    }

    if (!env.DB) {
      return errorJson(503, 'db_unavailable', 'Database binding is not configured');
    }

    const parsedBody = await parseJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const update = parsedBody.data as TelegramUpdate;
    const callbackQuery = update?.callback_query;
    if (!callbackQuery) {
      return json({ ok: true, handled: false });
    }

    const expectedChatId = env.TELEGRAM_CHAT_ID?.trim();
    if (expectedChatId) {
      const incomingChatId = callbackQuery.message?.chat?.id;
      if (incomingChatId === undefined || String(incomingChatId) !== expectedChatId) {
        return errorJson(403, 'forbidden_chat', 'Callback originates from an unauthorized chat');
      }
    }

    const parsed = parseModerationCallback(callbackQuery.data);
    if (!parsed) {
      await answerTelegramCallback(env, callbackQuery.id, 'Unsupported moderation action');
      return json({ ok: true, handled: false });
    }

    const updated = await moderateItem(env.DB, {
      entity: parsed.entity,
      id: parsed.id,
      status: parsed.status,
    });

    const feedback = updated
      ? `Marked ${parsed.entity} as ${parsed.status}`
      : 'Item not found or already updated';

    await answerTelegramCallback(env, callbackQuery.id, feedback);

    if (updated && callbackQuery.message) {
      await clearTelegramInlineKeyboard(
        env,
        callbackQuery.message.chat.id,
        callbackQuery.message.message_id,
      );
    }

    return json({
      ok: true,
      handled: true,
      updated,
      entity: parsed.entity,
      id: parsed.id,
      status: parsed.status,
    });
  } catch (error) {
    return internalErrorJson('telegram:webhook:POST', error);
  }
};
