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

## Browser

React, Vite, Tailwind and Radix (shadcn/ui style) under `platform/web`. `npm run platform:dev` starts a seeded server on port 5173. `/__dev/login?as=cashier&market=ID` signs in as anyone in the seed. Add `-- --dist` to serve the build under the production security headers.

- Staff area: `src/staff/<area>/routes.ts` exports `routes: Route[]` (see `src/staff/registry.ts`), `src/staff/<area>/lang.ts` exports `words: Pack`. The shell finds both. Each screen is a default export receiving `{ params }`.
- Customer pages: everything under `src/shop/`, mounted from `src/shop/shell.tsx`.
- `src/lib/api.ts`: `useView('orders', { state })` reads, `useDo()` runs a command with its replay key, fresh-code prompt and lasting outcome. `shop.get` and `shop.post` are the customer routes.
- `src/ui/index.tsx`: Button, Input, Select, Field, Check, Badge, State, Notice, Outcome, Ready, Dialog (also a side sheet), Tabs, Table, Page, Section, Facts. `src/ui/form.tsx`: `ShapeForm` draws a form from a server shape, `MoneyInput` handles rupiah and sen.
- `<Records kind="supplier" subject={id} />` from `src/staff/core/Records.tsx` gives a complete list, form, review and history for any record kind.
- Words: `t('key')`. Field labels are `f.<field>`, refusals `err.<CODE>`, option values `v.<field>.<value>`, states `state.<name>`, record kinds `kind.<kind>`.
- The style policy forbids injected style elements and inline style attributes in HTML. Use classes. Do not use Radix Select or Dialog, which inject styles.
- Every command, read and record kind with its input is listed in `docs/platform/CONTRACTS.md`. Regenerate it with `node platform/tools/contracts.ts`.

## Blocked outside this repository

- Live marketplace calls: no partner app credentials or seller grants exist. `docs/commerce/SELLER_ACCESS.md` lists what the owner supplies. The build environment cannot reach the vendor sites, so their pages were read in a normal browser. `docs/commerce/VENDOR_APIS.md` has the facts, and Shopee's signature is unproven until a sandbox or live call succeeds.
- Cloudflare deployment: the account plan could not be read, and the kit stops deployment until it is confirmed Free.
