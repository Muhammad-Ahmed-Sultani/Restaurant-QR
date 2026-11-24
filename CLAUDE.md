# Restaurant QR ordering system

Read `SRS.md` first, every session. It is the single source of truth. If a request
conflicts with it, stop and ask. Do not copy it here.

## Rules
- This is a PROTOTYPE. Stay inside the phase you were asked to build (SRS section 14).
  No extra features, no hardening, no new libraries without a stated reason.
- Every business table needs `restaurant_id`. Nothing is hardcoded per restaurant
  (no names, no currency). Settings come from `restaurants.settings`.
- `SUPABASE_SERVICE_ROLE_KEY` is server-only. Only `src/lib/supabase/admin.ts` uses it,
  and only from server code. Never import it into a client component.
- Customer routes validate `qr_token` and read prices from the database.
- Env validation happens when a client is created, never on import, so the app builds
  without real keys.

## Commands (PowerShell 5.1: chain with `;`, not `&&`)
- `npm run dev` : start dev server (http://localhost:3000)
- `npm run lint` : ESLint
- `npm run typecheck` : `tsc --noEmit`
- `npm run build` : production build

Lint, typecheck and build must all pass before a session ends.
