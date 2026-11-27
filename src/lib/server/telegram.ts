import { escapeHtml, timingSafeEqual } from './security';
import type { AppEnv, ModerationStatus } from './types';

export type ModeratableTelegramEntity = 'comments' | 'peer_notes' | 'suggestions';

interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

const ENTITY_TO_CODE: Record<ModeratableTelegramEntity, 'c' | 'n' | 's'> = {
  comments: 'c',
  peer_notes: 'n',
  suggestions: 's',
};

const CODE_TO_ENTITY: Record<string, ModeratableTelegramEntity> = {
  c: 'comments',
  n: 'peer_notes',
  s: 'suggestions',
};

export interface ParsedModerationCallback {
  action: 'approve' | 'reject';
  status: ModerationStatus;
  entity: ModeratableTelegramEntity;
  id: string;
}

/**
 * Compact callback_data format (`mod:<a|r>:<c|n|s>:<id>`) stays well under
 * Telegram's 64-byte callback_data limit even with 36-character UUIDs.
 */
export function buildModerationKeyboard(
  entity: ModeratableTelegramEntity,
  id: string,
): InlineKeyboardMarkup {
  const code = ENTITY_TO_CODE[entity];
  return {
    inline_keyboard: [
      [
        { text: 'Approve', callback_data: `mod:a:${code}:${id}` },
        { text: 'Reject', callback_data: `mod:r:${code}:${id}` },
      ],
    ],
  };
}

export function parseModerationCallback(data: string | undefined | null): ParsedModerationCallback | null {
  if (!data) return null;
  const match = /^mod:(a|r):(c|n|s):([A-Za-z0-9_-]{1,48})$/.exec(data.trim());
  if (!match) return null;

  const [, actionCode, entityCode, id] = match;
  const entity = CODE_TO_ENTITY[entityCode];
  if (!entity) return null;

  const action = actionCode === 'a' ? 'approve' : 'reject';
  const status: ModerationStatus = action === 'approve' ? 'approved' : 'rejected';
  return { action, status, entity, id };
}

export async function verifyTelegramWebhookSecret(
  request: Request,
  env: Pick<AppEnv, 'TELEGRAM_WEBHOOK_SECRET'>,
): Promise<boolean> {
  const expected = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expected) return false;
  const header = request.headers.get('x-telegram-bot-api-secret-token')?.trim();
  if (!header) return false;
  return timingSafeEqual(header, expected);
}

export interface TelegramSendResult {
  sent: boolean;
  error?: string;
}

export async function sendTelegramNotification(
  env: Pick<AppEnv, 'TELEGRAM_BOT_TOKEN' | 'TELEGRAM_CHAT_ID'>,
  textHtml: string,
  replyMarkup?: InlineKeyboardMarkup,
  fetchImpl: typeof fetch = fetch,
): Promise<TelegramSendResult> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    return { sent: false, error: 'telegram-not-configured' };
  }

  try {
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: textHtml,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });

    if (!response.ok) {
      return { sent: false, error: `telegram-http-${response.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, error: 'telegram-network-error' };
  }
}

export async function answerTelegramCallback(
  env: Pick<AppEnv, 'TELEGRAM_BOT_TOKEN'>,
  callbackQueryId: string,
  text: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;
  try {
    await fetchImpl(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
      }),
    });
  } catch {
    // Best-effort acknowledgement
  }
}

export async function clearTelegramInlineKeyboard(
  env: Pick<AppEnv, 'TELEGRAM_BOT_TOKEN'>,
  chatId: number | string,
  messageId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;
  try {
    await fetchImpl(`https://api.telegram.org/bot${token}/editMessageReplyMarkup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      }),
    });
  } catch {
    // Best-effort UI cleanup
  }
}

export function formatInquiryTelegramHtml(inquiry: {
  intent: string;
  name: string;
  email: string;
  company: string | null;
  message: string;
}): string {
  const lines = [
    `<b>New Inquiry</b> (${escapeHtml(inquiry.intent)})`,
    `<b>From:</b> ${escapeHtml(inquiry.name)} &lt;${escapeHtml(inquiry.email)}&gt;`,
  ];
  if (inquiry.company) {
    lines.push(`<b>Company:</b> ${escapeHtml(inquiry.company)}`);
  }
  lines.push('', escapeHtml(inquiry.message));
  return lines.join('\n');
}

export function formatCommentTelegramHtml(comment: {
  postSlug: string;
  authorName: string;
  authorUrl: string | null;
  lang: string;
  body: string;
}): string {
  const lines = [
    `<b>New Comment</b> [${escapeHtml(comment.lang)}]`,
    `<b>Post:</b> <code>${escapeHtml(comment.postSlug)}</code>`,
    `<b>Author:</b> ${escapeHtml(comment.authorName)}${comment.authorUrl ? ` (${escapeHtml(comment.authorUrl)})` : ''}`,
    '',
    escapeHtml(comment.body),
  ];
  return lines.join('\n');
}

export function formatPeerNoteTelegramHtml(note: {
  authorName: string;
  role: string;
  company: string;
  relationship: string;
  lang: string;
  body: string;
  verifiedInvite: boolean;
}): string {
  const badge = note.verifiedInvite ? 'invite-verified' : 'open';
  return [
    `<b>New Peer Note</b> [${escapeHtml(note.lang)} · ${badge}]`,
    `<b>Author:</b> ${escapeHtml(note.authorName)} — ${escapeHtml(note.role)} at ${escapeHtml(note.company)}`,
    `<b>Relationship:</b> ${escapeHtml(note.relationship)}`,
    '',
    escapeHtml(note.body),
  ].join('\n');
}

export function formatSuggestionTelegramHtml(suggestion: {
  kind: string;
  authorName: string | null;
  lang: string;
  isPublic: boolean;
  body: string;
}): string {
  const who = suggestion.authorName ? escapeHtml(suggestion.authorName) : 'Anonymous';
  const visibility = suggestion.isPublic ? 'public' : 'private';
  return [
    `<b>New Suggestion</b> (${escapeHtml(suggestion.kind)} · ${escapeHtml(suggestion.lang)} · ${visibility})`,
    `<b>From:</b> ${who}`,
    '',
    escapeHtml(suggestion.body),
  ].join('\n');
}
