import { withSchemaRetry } from './schema';
import type {
  CommentRecord,
  InquiryIntent,
  InquiryRecord,
  InquiryStatus,
  InviteTokenRecord,
  Lang,
  ModerationStatus,
  PeerNoteRecord,
  PublicComment,
  PublicPeerNote,
  PublicSuggestion,
  SuggestionKind,
  SuggestionRecord,
} from './types';
import type { AdminModerateInput, AdminQueueQuery } from './validation';

function nowIso(): string {
  return new Date().toISOString();
}

export interface CreateInquiryParams {
  id?: string;
  intent: InquiryIntent;
  name: string;
  email: string;
  company: string | null;
  message: string;
}

export async function createInquiry(
  db: D1Database,
  params: CreateInquiryParams,
): Promise<InquiryRecord> {
  const id = params.id ?? crypto.randomUUID();
  const createdAt = nowIso();
  const status: InquiryStatus = 'new';

  await withSchemaRetry(db, () =>
    db
      .prepare(
        `INSERT INTO inquiries (id, intent, name, email, company, message, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        params.intent,
        params.name,
        params.email,
        params.company,
        params.message,
        status,
        createdAt,
      )
      .run(),
  );

  return {
    id,
    intent: params.intent,
    name: params.name,
    email: params.email,
    company: params.company,
    message: params.message,
    status,
    created_at: createdAt,
  };
}

export async function listApprovedComments(
  db: D1Database,
  postSlug: string,
): Promise<PublicComment[]> {
  const result = await withSchemaRetry(db, () =>
    db
      .prepare(
        `SELECT id, post_slug, author_name, author_url, lang, body, created_at
         FROM comments
         WHERE post_slug = ? AND status = 'approved'
         ORDER BY created_at ASC`,
      )
      .bind(postSlug)
      .all<CommentRecord>(),
  );

  return (result.results ?? []).map((row) => ({
    id: row.id,
    postSlug: row.post_slug,
    authorName: row.author_name,
    authorUrl: row.author_url,
    lang: row.lang,
    body: row.body,
    createdAt: row.created_at,
  }));
}

export interface CreateCommentParams {
  id?: string;
  postSlug: string;
  authorName: string;
  authorUrl: string | null;
  lang: Lang;
  body: string;
}

export async function createComment(
  db: D1Database,
  params: CreateCommentParams,
): Promise<CommentRecord> {
  const id = params.id ?? crypto.randomUUID();
  const createdAt = nowIso();
  const status: ModerationStatus = 'pending';

  await withSchemaRetry(db, () =>
    db
      .prepare(
        `INSERT INTO comments (id, post_slug, author_name, author_url, lang, body, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        params.postSlug,
        params.authorName,
        params.authorUrl,
        params.lang,
        params.body,
        status,
        createdAt,
      )
      .run(),
  );

  return {
    id,
    post_slug: params.postSlug,
    author_name: params.authorName,
    author_url: params.authorUrl,
    lang: params.lang,
    body: params.body,
    status,
    created_at: createdAt,
  };
}

export async function listApprovedPeerNotes(db: D1Database): Promise<PublicPeerNote[]> {
  const result = await withSchemaRetry(db, () =>
    db
      .prepare(
        `SELECT id, author_name, role, company, relationship, lang, body, invite_token_id, created_at
         FROM peer_notes
         WHERE status = 'approved'
         ORDER BY created_at DESC`,
      )
      .all<PeerNoteRecord>(),
  );

  return (result.results ?? []).map((row) => ({
    id: row.id,
    authorName: row.author_name,
    role: row.role,
    company: row.company,
    relationship: row.relationship,
    lang: row.lang,
    body: row.body,
    verifiedInvite: Boolean(row.invite_token_id),
    createdAt: row.created_at,
  }));
}

export async function findValidInviteToken(
  db: D1Database,
  tokenHash: string,
  currentIso: string = nowIso(),
): Promise<InviteTokenRecord | null> {
  const row = await withSchemaRetry(db, () =>
    db
      .prepare(
        `SELECT id, token_hash, label, max_uses, uses_count, expires_at, created_at
         FROM invite_tokens
         WHERE token_hash = ?
           AND uses_count < max_uses
           AND (expires_at IS NULL OR expires_at > ?)
         LIMIT 1`,
      )
      .bind(tokenHash, currentIso)
      .first<InviteTokenRecord>(),
  );

  return row ?? null;
}

/**
 * Atomically consumes one use of an invite token if it is still valid and
 * below `max_uses`. Returns true only when the conditional update modified a row.
 */
export async function consumeInviteToken(
  db: D1Database,
  inviteTokenId: string,
  currentIso: string = nowIso(),
): Promise<boolean> {
  const result = await withSchemaRetry(db, () =>
    db
      .prepare(
        `UPDATE invite_tokens
         SET uses_count = uses_count + 1
         WHERE id = ?
           AND uses_count < max_uses
           AND (expires_at IS NULL OR expires_at > ?)`,
      )
      .bind(inviteTokenId, currentIso)
      .run(),
  );

  return (result.meta?.changes ?? 0) === 1;
}

export interface CreateInviteTokenParams {
  id?: string;
  tokenHash: string;
  label: string;
  maxUses: number;
  expiresAt: string | null;
}

export async function createInviteToken(
  db: D1Database,
  params: CreateInviteTokenParams,
): Promise<InviteTokenRecord> {
  const id = params.id ?? crypto.randomUUID();
  const createdAt = nowIso();

  await withSchemaRetry(db, () =>
    db
      .prepare(
        `INSERT INTO invite_tokens (id, token_hash, label, max_uses, uses_count, expires_at, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
      )
      .bind(id, params.tokenHash, params.label, params.maxUses, params.expiresAt, createdAt)
      .run(),
  );

  return {
    id,
    token_hash: params.tokenHash,
    label: params.label,
    max_uses: params.maxUses,
    uses_count: 0,
    expires_at: params.expiresAt,
    created_at: createdAt,
  };
}

export interface CreatePeerNoteParams {
  id?: string;
  authorName: string;
  role: string;
  company: string;
  relationship: string;
  lang: Lang;
  body: string;
  inviteTokenId: string | null;
}

export async function createPeerNote(
  db: D1Database,
  params: CreatePeerNoteParams,
): Promise<PeerNoteRecord> {
  const id = params.id ?? crypto.randomUUID();
  const createdAt = nowIso();
  const status: ModerationStatus = 'pending';

  await withSchemaRetry(db, () =>
    db
      .prepare(
        `INSERT INTO peer_notes (id, author_name, role, company, relationship, lang, body, invite_token_id, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        params.authorName,
        params.role,
        params.company,
        params.relationship,
        params.lang,
        params.body,
        params.inviteTokenId,
        status,
        createdAt,
      )
      .run(),
  );

  return {
    id,
    author_name: params.authorName,
    role: params.role,
    company: params.company,
    relationship: params.relationship,
    lang: params.lang,
    body: params.body,
    invite_token_id: params.inviteTokenId,
    status,
    created_at: createdAt,
  };
}

export async function listApprovedPublicSuggestions(
  db: D1Database,
): Promise<PublicSuggestion[]> {
  const result = await withSchemaRetry(db, () =>
    db
      .prepare(
        `SELECT id, kind, author_name, lang, body, answer, created_at
         FROM suggestions
         WHERE status = 'approved' AND is_public = 1
         ORDER BY created_at DESC`,
      )
      .all<SuggestionRecord>(),
  );

  return (result.results ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    authorName: row.author_name,
    lang: row.lang,
    body: row.body,
    answer: row.answer,
    createdAt: row.created_at,
  }));
}

export interface CreateSuggestionParams {
  id?: string;
  kind: SuggestionKind;
  authorName: string | null;
  lang: Lang;
  body: string;
  isPublic: boolean;
}

export async function createSuggestion(
  db: D1Database,
  params: CreateSuggestionParams,
): Promise<SuggestionRecord> {
  const id = params.id ?? crypto.randomUUID();
  const createdAt = nowIso();
  const status: ModerationStatus = 'pending';
  const isPublicInt = params.isPublic ? 1 : 0;

  await withSchemaRetry(db, () =>
    db
      .prepare(
        `INSERT INTO suggestions (id, kind, author_name, lang, body, answer, is_public, status, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      )
      .bind(
        id,
        params.kind,
        params.authorName,
        params.lang,
        params.body,
        isPublicInt,
        status,
        createdAt,
      )
      .run(),
  );

  return {
    id,
    kind: params.kind,
    author_name: params.authorName,
    lang: params.lang,
    body: params.body,
    answer: null,
    is_public: isPublicInt,
    status,
    created_at: createdAt,
  };
}

export interface ModerationQueueResult {
  inquiries: InquiryRecord[];
  peer_notes: PeerNoteRecord[];
  comments: CommentRecord[];
  suggestions: SuggestionRecord[];
}

export async function listModerationQueue(
  db: D1Database,
  query: AdminQueueQuery,
): Promise<ModerationQueueResult> {
  return withSchemaRetry(db, async () => {
    const limit = query.limit ?? 50;
    const result: ModerationQueueResult = {
      inquiries: [],
      peer_notes: [],
      comments: [],
      suggestions: [],
    };

    if (!query.entity || query.entity === 'inquiries') {
      const stmt = query.status
        ? db
            .prepare(
              `SELECT id, intent, name, email, company, message, status, created_at
               FROM inquiries WHERE status = ? ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(query.status, limit)
        : db
            .prepare(
              `SELECT id, intent, name, email, company, message, status, created_at
               FROM inquiries ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(limit);
      result.inquiries = (await stmt.all<InquiryRecord>()).results ?? [];
    }

    if (!query.entity || query.entity === 'peer_notes') {
      const stmt = query.status
        ? db
            .prepare(
              `SELECT id, author_name, role, company, relationship, lang, body, invite_token_id, status, created_at
               FROM peer_notes WHERE status = ? ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(query.status, limit)
        : db
            .prepare(
              `SELECT id, author_name, role, company, relationship, lang, body, invite_token_id, status, created_at
               FROM peer_notes ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(limit);
      result.peer_notes = (await stmt.all<PeerNoteRecord>()).results ?? [];
    }

    if (!query.entity || query.entity === 'comments') {
      const stmt = query.status
        ? db
            .prepare(
              `SELECT id, post_slug, author_name, author_url, lang, body, status, created_at
               FROM comments WHERE status = ? ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(query.status, limit)
        : db
            .prepare(
              `SELECT id, post_slug, author_name, author_url, lang, body, status, created_at
               FROM comments ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(limit);
      result.comments = (await stmt.all<CommentRecord>()).results ?? [];
    }

    if (!query.entity || query.entity === 'suggestions') {
      const stmt = query.status
        ? db
            .prepare(
              `SELECT id, kind, author_name, lang, body, answer, is_public, status, created_at
               FROM suggestions WHERE status = ? ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(query.status, limit)
        : db
            .prepare(
              `SELECT id, kind, author_name, lang, body, answer, is_public, status, created_at
               FROM suggestions ORDER BY created_at DESC LIMIT ?`,
            )
            .bind(limit);
      result.suggestions = (await stmt.all<SuggestionRecord>()).results ?? [];
    }

    return result;
  });
}

export async function moderateItem(
  db: D1Database,
  input: AdminModerateInput,
): Promise<boolean> {
  return withSchemaRetry(db, async () => {
    if (input.entity === 'inquiries') {
      const res = await db
        .prepare(`UPDATE inquiries SET status = ? WHERE id = ?`)
        .bind(input.status, input.id)
        .run();
      return (res.meta?.changes ?? 0) > 0;
    }

    if (input.entity === 'peer_notes') {
      const res = await db
        .prepare(`UPDATE peer_notes SET status = ? WHERE id = ?`)
        .bind(input.status, input.id)
        .run();
      return (res.meta?.changes ?? 0) > 0;
    }

    if (input.entity === 'comments') {
      const res = await db
        .prepare(`UPDATE comments SET status = ? WHERE id = ?`)
        .bind(input.status, input.id)
        .run();
      return (res.meta?.changes ?? 0) > 0;
    }

    // suggestions (supports optional answer + isPublic updates)
    const hasAnswer = input.answer !== undefined;
    const hasIsPublic = input.isPublic !== undefined;

    if (hasAnswer && hasIsPublic) {
      const res = await db
        .prepare(`UPDATE suggestions SET status = ?, answer = ?, is_public = ? WHERE id = ?`)
        .bind(input.status, input.answer, input.isPublic ? 1 : 0, input.id)
        .run();
      return (res.meta?.changes ?? 0) > 0;
    }

    if (hasAnswer) {
      const res = await db
        .prepare(`UPDATE suggestions SET status = ?, answer = ? WHERE id = ?`)
        .bind(input.status, input.answer, input.id)
        .run();
      return (res.meta?.changes ?? 0) > 0;
    }

    if (hasIsPublic) {
      const res = await db
        .prepare(`UPDATE suggestions SET status = ?, is_public = ? WHERE id = ?`)
        .bind(input.status, input.isPublic ? 1 : 0, input.id)
        .run();
      return (res.meta?.changes ?? 0) > 0;
    }

    const res = await db
      .prepare(`UPDATE suggestions SET status = ? WHERE id = ?`)
      .bind(input.status, input.id)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  });
}
