# Handoff

Branch `build/platform` is the integration branch. The kit pilot at the repository root is kept as the regression specimen (`npm run check`). The production platform lives in `platform/`.

## State

- Server for all 30 modules is written in `platform/server`, with migrations in `platform/migrations` and fictional data for both markets in `platform/tools/seed.ts`.
- `npx tsc -p platform` passes. The two-market seed runs on a real D1 engine and every journal balances.
- Acceptance tests for the platform are not written yet, so every requirement is still unverified.

## Conventions

- Run Node 24. TypeScript runs directly, so use erasable syntax and `.ts` import endings.
- Staff change: `POST /api/v1/staff/do/<command>` with JSON input, header `x-rona: 1` and `idempotency-key`. Staff read: `GET /api/v1/staff/<view>`. Commands are registered with `define()`, reads in `platform/server/views.ts`.
- A result of `{ "pending": "ap_…" }` means another person has to run `approval.decide`.
- Refusals are `{ "code": "…", "detail": {} }`. `STEP_UP` asks for a fresh authenticator code at `/api/v1/staff/step-up`.
- Reviewed records use `doc.save` and `doc.move` with the kinds in `platform/server/kinds.ts`.
- Tests open a seeded copy with `open()` from `platform/tests/rig.ts`. `t.do('ID', 'cashier', command, input)` runs as that person.

## Browser stack

React, Vite, Tailwind and Radix (shadcn/ui style) under `platform/web`. Customer screens go in `platform/web/src/shop/<area>/`, staff screens in `platform/web/src/staff/<area>/`. Each area has a `routes.ts` and a `lang.ts` that the shell picks up without edits to shared files.

## Blocked outside this repository

- Live marketplace calls: no partner app credentials or seller grants, and the vendor documentation sites are not reachable from the build environment.
- Cloudflare deployment: the account plan could not be read, and the kit stops deployment until it is confirmed Free.
