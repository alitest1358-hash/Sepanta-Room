# Redesign Preview · «Sepanta POP»

Bold / colorful / cinematic redesign of the Sepanta Hotel guest + admin UI,
applied directly to the real app code (`artifacts/sepanta-hotel`).

## What changed

| File | Change |
|------|--------|
| `artifacts/sepanta-hotel/src/index.css` | Full visual redesign. Guest side: warm light canvas, floating aurora blobs, gradient cards, big soft shadows, springy hover/entrance animations. Admin side: dark indigo console with vivid gradient accents (violet/coral/teal/gold), gradient metric numbers, colorful status pills. |
| `artifacts/sepanta-hotel/src/App.tsx` | `framer-motion` cinematic page transitions (AnimatePresence + spring rise) for every guest section and every admin route; aurora backdrop component; Clerk widget theme recolored to match. |
| `artifacts/sepanta-hotel/.env.local` | Local demo env: placeholder Clerk key + `VITE_LOCAL_ADMIN_DEMO=1` (skips Clerk session wait in dev only). |
| `local-dev/mock-api.mjs` | In-memory demo API implementing `lib/api-spec/openapi.yaml` (menu, orders, requests, feedback, rooms, admin session, dashboard) so the whole UI runs without PostgreSQL/Clerk. |
| `local-dev/design-a.css`, `design-b.css` | The two source parts that were concatenated into the new `index.css` (kept for reference / future regeneration). |

## Run the demo locally

```bash
pnpm install
node local-dev/mock-api.mjs                                   # mock API on :5000
cd artifacts/sepanta-hotel
PORT=3000 pnpm exec vite --config vite.config.local.ts        # web on :3000
```

Open a room link (token must be 40+ chars):

```
http://localhost:3000/?roomToken=demorooma1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8
```

Admin console: `http://localhost:3000/admin` (mock session, no login needed).
Sign-out button and real Clerk auth require the real stack (PostgreSQL + Clerk keys) as described in `DEV_LOCAL.md`.

## Notes

- All order/service/feedback data is demo data; placing an order mutates the mock's in-memory state only.
- The `VITE_LOCAL_ADMIN_DEMO` bypass is guarded by `import.meta.env.DEV` and never affects production builds.
- To go back to the original design: `git checkout main -- artifacts/sepanta-hotel/src` (redesign lives on its own branch).
