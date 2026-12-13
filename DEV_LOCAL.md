# Running Sepanta Room outside Replit

This repo was built on Replit and depends on a few platform pieces (platform
router, GitHub OAuth for Clerk, secrets). Everything below is what you need to
run it on a plain machine / VPS / Docker host.

> Verified end-to-end on 2026-12-13: install → DB push → seed → API on :5000 →
> web on :3000 (guest ordering flow + order tracking confirmed working).

---

## 1. Prerequisites

| Tool | Version used |
|------|--------------|
| Node.js | 20+ (repo targets 24; 20 works, tested) |
| pnpm | 10.x (`npm i -g pnpm@10`) |
| PostgreSQL | 15+ (tested on 19) |

## 2. One-time setup

```bash
pnpm install
cp .env.example artifacts/api-server/.env        # then edit it
cp .env.example artifacts/sepanta-hotel/.env.local  # only needs VITE_CLERK_PUBLISHABLE_KEY
```

Create the database and load the schema + demo data:

```bash
export DATABASE_URL="postgresql://postgres@127.0.0.1:5433/sepanta"
pnpm --filter @workspace/db run push          # create tables
pnpm --filter @workspace/api-server run seed-demo   # demo menu + rooms (optional)
```

## 3. Run (two terminals)

```bash
# Terminal 1 — API server (port 5000)
cd artifacts/api-server && set -a && . ./.env && set +a && pnpm run dev

# Terminal 2 — web app (port 3000)
cd artifacts/sepanta-hotel && PORT=3000 pnpm exec vite --config vite.config.local.ts
```

Open **http://localhost:3000/**.

### Getting into the guest app

The guest app only works from a room QR link (`/?roomToken=...`). Since the DB
stores only a hash of each token, generate a demo link with:

```bash
export DATABASE_URL="postgresql://postgres@127.0.0.1:5433/sepanta"
GUEST_APP_URL=http://localhost:3000 \
  pnpm --filter @workspace/db exec tsx ./scripts/make-demo-room.mts "DEMO · Room 101"
```

It prints a URL like `http://localhost:3000/?roomToken=...` — open it and you
can order food, request housekeeping, leave feedback and track the order.

## 4. Staff / admin portal — requires real Clerk keys

`/admin` is protected by Clerk. Without real keys the app boots but the admin
gate stays on a skeleton (Clerk can't load a session with a placeholder key).

1. Create a free instance at <https://dashboard.clerk.com>.
2. Put `pk_test_…` / `sk_test_…` in `artifacts/api-server/.env`
   (`CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY`).
3. Put the **same** `pk_test_…` in `artifacts/sepanta-hotel/.env.local` as
   `VITE_CLERK_PUBLISHABLE_KEY`.
4. Set `SEPANTA_ADMIN_EMAIL` to the email you'll sign up with.
5. Restart both servers → open `/sign-up` → create the account with that email
   → go to `/admin` → click **Activate manager access** (bootstrap).

After that every staff member signs in at `/sign-in`; you add them in the
`hotel_admins` table (or extend the admin UI) to grant access.

## 5. What changed vs. the Replit setup

| File | Why |
|------|-----|
| `artifacts/sepanta-hotel/vite.config.local.ts` | Replit config hard-requires `PORT`/`BASE_PATH` and Replit-only Vite plugins (cartographer, dev-banner). This one runs anywhere and proxies `/api` → `:5000`. |
| `artifacts/api-server/src/app.ts` | Now serves `/menu/*` (menu photos) itself via `express.static`. Previously the Replit platform router served those paths; without it every menu photo 404'd because the API returns absolute image URLs. |
| `lib/db/scripts/make-demo-room.mts` | Prints a working guest QR URL for a demo room (tokens are hashed in the DB, so they can't be recovered later). |
| `.env.example` | Documents every env var the two services read. |
| `.gitignore` | Added `.env` / `.env.local` so keys are never committed. |
| `artifacts/api-server/src/lib/rateLimit.ts` | In-process rate limiting (per room token + per IP) for guest write endpoints. |
| `artifacts/api-server/src/app.ts` | CORS is now same-origin by default; set `CORS_ORIGINS` for a cross-origin frontend. Global JSON error handler. |
| `lib/db/scripts/purge-demo.mts` | `--apply` removes ALL demo rooms/menu and guest data attached to demo rooms. Dry-run by default. |

## 5b. Demo data lifecycle

- `seed-demo` seeds demo rooms + menu (`isDemo` flags).
- `make-demo-room.mts` gives you a working guest QR link for a demo room.
- `purge-demo.mts` (in `lib/db/scripts/`) removes every demo room, demo
  category/product and any guest data attached to demo rooms. Run it before
  entering real hotel data. Real rooms/products are never touched.

## 6. Production notes

- Build the API with `pnpm --filter @workspace/api-server run build`, then run
  `node dist/index.mjs` from `artifacts/api-server` (keep that cwd so the
  bundle can find the menu images — or set `MENU_IMAGES_DIR`).
- Build the web app with the **stock** `vite.config.ts` only on Replit (it
  needs `PORT`/`BASE_PATH`); for any other host use
  `pnpm exec vite build --config vite.config.local.ts`.
- Serve the web build (`artifacts/sepanta-hotel/dist/public`) behind the same
  origin as `/api` (the frontend calls `/api/...` with cookies — CORS is
  enabled on the API, but same-origin is simplest for Clerk cookies).
- Put real Clerk keys and a strong Postgres password in place before exposing
  anything publicly.
