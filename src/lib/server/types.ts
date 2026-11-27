export type Lang = 'en' | 'fa';

export type InquiryIntent = 'hiring' | 'consulting' | 'hi';
export type InquiryStatus = 'new' | 'read' | 'replied' | 'archived' | 'spam';

export type ModerationStatus = 'pending' | 'approved' | 'rejected';
export type SuggestionKind = 'topic' | 'ama' | 'feedback';
export type ModerationEntity = 'inquiries' | 'peer_notes' | 'comments' | 'suggestions';

export interface InquiryRecord {
  id: string;
  intent: InquiryIntent;
  name: string;
  email: string;
  company: string | null;
  message: string;
  status: InquiryStatus;
  created_at: string;
}

export interface InviteTokenRecord {
  id: string;
  token_hash: string;
  label: string;
  max_uses: number;
  uses_count: number;
  expires_at: string | null;
  created_at: string;
}

export interface PeerNoteRecord {
  id: string;
  author_name: string;
  role: string;
  company: string;
  relationship: string;
  lang: Lang;
  body: string;
  invite_token_id: string | null;
  status: ModerationStatus;
  created_at: string;
}

export interface CommentRecord {
  id: string;
  post_slug: string;
  author_name: string;
  author_url: string | null;
  lang: Lang;
  body: string;
  status: ModerationStatus;
  created_at: string;
}

export interface SuggestionRecord {
  id: string;
  kind: SuggestionKind;
  author_name: string | null;
  lang: Lang;
  body: string;
  answer: string | null;
  is_public: number; // 0 | 1 in SQLite/D1
  status: ModerationStatus;
  created_at: string;
}

export interface PublicPeerNote {
  id: string;
  authorName: string;
  role: string;
  company: string;
  relationship: string;
  lang: Lang;
  body: string;
  verifiedInvite: boolean;
  createdAt: string;
}

export interface PublicComment {
  id: string;
  postSlug: string;
  authorName: string;
  authorUrl: string | null;
  lang: Lang;
  body: string;
  createdAt: string;
}

export interface PublicSuggestion {
  id: string;
  kind: SuggestionKind;
  authorName: string | null;
  lang: Lang;
  body: string;
  answer: string | null;
  createdAt: string;
}

export interface PulseRepo {
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  language: string | null;
  stars: number;
  forks: number;
  pushedAt: string;
}

export interface PulseEvent {
  id: string;
  type: string;
  repo: string;
  createdAt: string;
  summary: string;
}

export interface GitHubPulseData {
  username: string;
  repos: PulseRepo[];
  recentEvents: PulseEvent[];
  fetchedAt: string;
  stale: boolean;
  source: 'live' | 'cache' | 'stale-cache' | 'fallback';
}

export interface AppEnv {
  DB?: D1Database;
  PULSE_CACHE?: KVNamespace;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  ADMIN_TOKEN?: string;
  ARVAN_ORIGIN_SECRET?: string;
  GITHUB_USERNAME?: string;
  GITHUB_TOKEN?: string;
  PUBLIC_ORIGIN?: string;
}
