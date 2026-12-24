# Open defects

None known. All 252 independent checks pass on `build/platform` 7d05873, 24 December 2026, with synthetic data on a local D1 engine.

The last four defects were closed on this revision: a reused key reopening a delivery address (X01), the staff order read showing an address without a record (X01), a delivery address kept after erasure (R096.1), and removals the release gate missed (R016.2). Their tests stay in `server/surfaces.test.ts` and `platform/release.test.mjs`.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, and the deployed Cloudflare account. The marketplace checks use stand-in sellers. A pass here is not legal, payment, seller or independent security approval.
