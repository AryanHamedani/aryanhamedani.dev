# aryanhamedani.dev

Personal website, engineering portfolio, bilingual writing platform (`en` / `fa`), and interactive APIs for **Aryan Hamedani**, built with **Astro + Cloudflare Workers + D1 + KV + Tailwind CSS v4**.

## Stack

- **Framework:** Astro + `@astrojs/cloudflare` (Cloudflare Workers runtime)
- **Content:** Astro Content Collections (`work`, `writing`, `projects`) + `@astrojs/mdx`, `@astrojs/sitemap`, `@astrojs/rss`
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Storage:** Cloudflare D1 (`DB`) + Cloudflare KV (`PULSE_CACHE`)
- **Security & Moderation:** Cloudflare Turnstile (fail-closed), timing-safe admin token auth, Telegram Bot notifications with inline Approve/Reject webhook
- **Testing:** Vitest + `node:sqlite` backed D1 test adapter

## Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local `.dev.vars` file from `.env.example` (never commit `.dev.vars` or `.env`):

   ```bash
   cp .env.example .dev.vars
   ```

3. Apply the D1 migration locally:

   ```bash
   npx wrangler d1 migrations apply aryanhamedani-db --local
   ```

4. Run the dev server, tests, or production build:

   ```bash
   npm run dev
   npm test
   npm run build
   ```

## Cloudflare Provisioning & Deploy

1. Create the D1 database and KV namespace, then replace the placeholder IDs in `wrangler.jsonc`:

   ```bash
   npx wrangler d1 create aryanhamedani-db
   npx wrangler kv namespace create PULSE_CACHE
   ```

2. Apply D1 migrations to production:

   ```bash
   npx wrangler d1 migrations apply aryanhamedani-db --remote
   ```

3. Configure secrets in Cloudflare Workers:

   ```bash
   npx wrangler secret put TURNSTILE_SECRET_KEY
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_CHAT_ID
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   npx wrangler secret put ADMIN_TOKEN
   # Optional for higher GitHub API rate limits:
   npx wrangler secret put GITHUB_TOKEN
   ```

4. Register the Telegram webhook with your secret token:

   ```bash
   curl -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{
       "url": "https://aryanhamedani.dev/api/telegram/webhook",
       "secret_token": "'"${TELEGRAM_WEBHOOK_SECRET}"'"
     }'
   ```

5. Build and deploy:

   ```bash
   npm run build
   npx wrangler deploy
   ```

## API Endpoints

| Method & Path | Auth / Protection | Purpose |
| --- | --- | --- |
| `POST /api/contact` | Turnstile + KV rate limit + honeypot | Store inquiry in D1 & send Telegram notification |
| `GET /api/comments?slug=...` | Public | List approved comments for a writing post |
| `POST /api/comments` | Turnstile + KV rate limit + honeypot | Submit pending comment & ping Telegram with Approve/Reject |
| `GET /api/notes` | Public | List approved peer notes |
| `POST /api/notes` | Turnstile + KV rate limit + optional invite token | Submit pending peer note & ping Telegram with Approve/Reject |
| `GET /api/suggestions` | Public | List approved public AMA/topic/feedback items |
| `POST /api/suggestions` | Turnstile + KV rate limit + honeypot | Submit pending suggestion & ping Telegram with Approve/Reject |
| `GET /api/pulse` | Public (KV cached) | GitHub activity & owned repos with stale/offline fallback |
| `POST /api/telegram/webhook` | `X-Telegram-Bot-Api-Secret-Token` | Handle Telegram inline Approve/Reject moderation callbacks |
| `GET /api/admin/queue` | `ADMIN_TOKEN` (Bearer or `admin_token` cookie) | List moderation queue items across tables |
| `POST /api/admin/moderate` | `ADMIN_TOKEN` | Update item status, answer suggestions, toggle `isPublic` |
| `POST /api/admin/invites` | `ADMIN_TOKEN` | Mint single/multi-use peer-note invite tokens |
