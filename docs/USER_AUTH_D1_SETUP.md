# HoloViewer User Auth (Google OIDC) & Watch History D1 Setup Guide

This feature runs on an **isolated Cloudflare D1 database (`USER_DB`)** and degrades gracefully when unconfigured (anonymous `localStorage` mode + `youtube-nocookie.com` default).

## 1. Create Independent Cloudflare D1 Database
```bash
npx wrangler d1 create holoviewer-users
```
Copy the returned `database_id` and add the binding to `cloudflare/wrangler.json`:
```json
"d1_databases": [
  {
    "binding": "USER_DB",
    "database_name": "holoviewer-users",
    "database_id": "<YOUR_DATABASE_ID>"
  }
]
```

## 2. Apply Schema
```bash
npx wrangler d1 execute holoviewer-users --remote --file=cloudflare/user-db-schema.sql
```

## 3. Configure Google OAuth 2.0 (Basic Scope Only — No Sensitive YouTube Scopes)
In Google Cloud Console → APIs & Services → Credentials → Create OAuth 2.0 Client ID (Web application):
- **Authorized JavaScript origins**: `https://holodocchi.com`
- **Authorized redirect URIs**: `https://holodocchi.com/auth/google/callback`
- **Scopes used**: `openid email profile` only (no YouTube API verification required).

## 4. Set Cloudflare Worker Secrets
```bash
npx wrangler secret put GOOGLE_CLIENT_ID --config cloudflare/wrangler.json
npx wrangler secret put GOOGLE_CLIENT_SECRET --config cloudflare/wrangler.json
# Generate a random 32+ byte secret for stateless HMAC-SHA256 session cookies:
openssl rand -base64 32 | npx wrangler secret put SESSION_SECRET --config cloudflare/wrangler.json
```

## 5. Free Tier D1 Quota Protection
- Frontend batches watch duration updates every **3 minutes** (plus pause/pagehide via `sendBeacon`), using `ON CONFLICT DO UPDATE` atomic rollups.
- All queries use composite primary keys and indexed `user_id` lookups (zero full-table scans).
- Default embed remains `https://www.youtube-nocookie.com` until a signed-in user explicitly enables YouTube sync in `/me/` or the topbar menu.
