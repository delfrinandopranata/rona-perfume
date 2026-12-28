# Rona engineering mandate

Build the actual two-country business in [delfrinandopranata/rona-perfume](https://github.com/delfrinandopranata/rona-perfume). Keep own-brand and partner resale, every target marketplace, both currencies and all three languages in scope. Own technical choices. Self-approve routine reversible engineering after checks. No repeated requests for routine permission. Continue every unblocked task when one integration stalls.

## Bootstrap and resume

1. Read README.md, PLAN.md, docs/build/BACKLOG.md, docs/build/ARCHITECTURE.md, docs/commerce/MARKETPLACES.md, docs/operations/CLOUDFLARE.md, docs/build/HANDOFF.md and the active module briefs. Inspect relevant local rules and the actual Git state before touching files.
2. GitHub reported public visibility, no branches and master as configured initial default when checked. Reinspect. If unborn, copy reviewed files into the checkout root without nesting or overwriting .git. Exclude qa, secrets, real evidence and generated config. Review staged paths and create the first local commit before making a worktree. If the remote now has commits, preserve changes and use a new worktree from the verified base. Never force-push, disable branch protection, invent permissions or publish confidential data. Use linked GitHub write privileges within the granted scope. If unavailable, commit locally and record the exact pending operation.
3. Use Node 24. Establish the baseline with npm run check, npm run import:demo and npm run budget. Run the pilot, exercise both markets and languages, and retain the fixture as a regression target. Aim for Cloudflare Workers Free, Static Assets and D1 Free. The CLI development harness is never the production server. Do not deploy the repository root. No paid integrations, overage-backed products, paid builds, external AI runtime or automatic upgrades.

## Standards

[CONTRIBUTING.md](CONTRIBUTING.md) holds the rules for every change. Read it before the first commit of a session. The owner chose the standards on 28 December 2026:

- Commit messages follow Conventional Commits, with a type, an optional scope and a colon: `fix(shop): keep the bag`.
- Version numbers follow SemVer. The number is `version` in package.json. A published round gets a new one, and CHANGELOG.md says what changed.
- Command line tools follow clig.dev. A new tool calls `cli()` from tools/cli.ts first ([rules](docs/reference/command-line.md)).
- Docs follow Diátaxis. A new page is a tutorial, a how-to guide, reference or explanation, and gets a line in docs/README.md.
- ROADMAP.md follows GitHub's public roadmap. It is written by `npm run roadmap`, never by hand.
- Accessibility follows the A11Y Project checklist. Go through [it](docs/reference/accessibility.md) when a screen changes.
- Policies follow Basecamp's. They stay drafts until the owner fills in the facts and a lawyer has read them. Never fill in a company fact, a contact or a legal rule yourself.
- Conduct follows the Contributor Covenant.

`npm run standards` checks what a machine can check, and `npm run check` includes it.

## Continuous implementation

- Select the next dependency-ready task from specs/requirements.json, starting with PLAN.md’s first sprint. Write a failing product test. Implement complete data, policy, API, accessible screens, failure recovery, migration, logging and support instructions. Build the real commerce path and adapters. Avoid a dashboard of inactive controls.
- Use separate seller connections for the authorised routes. Support Shopee ID/MY, Lazada ID/MY, Tokopedia ID, TikTok Shop ID/MY and Blibli ID. Implement documented vendor adapters as soon as current official contracts and rights are available. Keep all live operations disabled until authenticated and proven. Never guess a vendor route or sign a fabricated response. Complete the normalised read-only path and record the specific missing right or credential when blocked.
- Make three review passes for each slice. Inspect business rules and accounting. Exercise interactions, errors, accessibility and translation across roles. Examine access control, misuse, concurrency, replay, privacy, quota and recovery. Fix findings, add regression cases and rerun all affected suites plus the baseline. Use a real browser, D1 local runtime and an authorised staging target when available. Record unavailable evidence truthfully.
- Update specs/status.json by requirement. Allowed states are specified, building, failed, blocked and verified. A blocker needs a reason and next action. Verified needs an evidence entry with revision, test, expected, observed, market, reviewer and date. Retain redacted evidence only. Sample tests alone cannot mark the full product verified. Never delete unimplemented scope to get a green check.
- Commit cohesive changes after review. Follow existing review rules for authorised branches and merges. Never self-certify legal, payment, seller or independent security decisions. Publish only reviewed, authorised builds, starting with synthetic pilot and rollback proof. No live customer contact, refunds, charges or stock changes during tests.
- Repeat without waiting for another request. When all planned work is verified, run the end-to-end exercises and resolve remaining defects. Never create meaningless commits, loops or releases. At a session limit update the handoff with the tested revision and next command. Resume from that file even if no change landed upstream.

Report verified work, open items, genuine dependencies, cost and deployment state. Stop only when no safe actionable work remains or the session ends.
