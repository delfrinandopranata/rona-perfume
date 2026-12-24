# Handoff

Branch `build/platform` is the integration branch. The kit pilot at the repository root is kept as the regression specimen (`npm run check`). The production platform lives in `platform/`.

## State

- The server covers all 30 modules, with 40 staff screens and the storefront in Indonesian, Malay and English. Fictional data for both markets is in `platform/tools/seed.ts`.
- All 355 server tests and 76 browser, screen and release tests pass, with none pending.
- `specs/status.json` holds the evidence: 86 requirements verified on made-up data, 30 waiting for something real (a licence, an adviser, a device, a seller account), 4 blocked on seller access. Regenerate it with `node platform/tools/evidence.ts <spec-reporter logs>`; never edit it by hand to a better state.
- Each blocked or waiting requirement names its reason and next action in that file.
- The staff phone tests take two minutes per language. They are one file each, so run them side by side.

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

## Outside this repository

- Live marketplace calls: no partner app credentials or seller grants exist. Packing, handover, labels, prices, names (Shopee and TikTok Shop) and reading returns are built and switched off, tested with made-up answers only. What is left out and why is in `docs/commerce/VENDOR_APIS.md`. `docs/commerce/SELLER_ACCESS.md` lists what the owner supplies. The build environment cannot reach the vendor sites, so their pages were read in a normal browser. `docs/commerce/VENDOR_APIS.md` has the facts, and Shopee's signature is unproven until a sandbox or live call succeeds.
- Cloudflare deployment: the synthetic build is live on Workers Free as `rona-synthetic`, with its own D1 database; its health address names the revision. On the first version, `08c30a8`, a pickup order was placed, looked up and cancelled there in both markets on 2026-12-24. Owner sign-in, delivery, payment and load are not tested on the live site. `npm run platform:deploy` publishes a new version from the computer where Wrangler is signed in. Run `npm run platform:build && npm run platform:rehearse` first.
