# Rona · Indonesia and Malaysia

A public-safe Claude implementation kit for Rona’s own fragrances and partner resale. It contains a runnable shopping pilot, an offline marketplace import rehearsal, a detailed build plan and deployment instructions. No real sale, stock change or external connection occurs.

## Start

Extract the archive. Open the rona-perfume directory in a coding workspace. Provide Claude with [the launch prompt](CLAUDE-PROMPT.md). If the project upload accepts text only, give it the instructions and attach the extracted tree to a code-capable workspace. Access to a GitHub link alone does not give an agent a copy of this kit.

With Node.js 24 and npm, run these commands in this directory.

```sh
npm run check
npm run import:demo
npm run budget
npm start
```

Open http://127.0.0.1:4173/ and switch between Indonesia and Malaysia. Try all three languages, filter discovery sets, add a bottle and allocate stock to shops. The server uses in-memory SQLite and the Worker handler. Refreshing clears the basket. The command-line importer works on synthetic normalised files only. No package installation, seller credentials, live customer data or cloud account are required for these checks. The SQLite runtime may print an experimental-feature warning.

The platform itself, with staff screens and database, lives in `platform/` on the branch `build/platform`. [Your first sale](docs/tutorials/first-sale.md) starts it on your computer in five steps.

## Where to go

| Goal | File |
|---|---|
| Understand the complete scope | [Master plan](PLAN.md) and [30 modules](docs/build/BACKLOG.md) |
| Run the autonomous build | [Claude rules](CLAUDE.md), [progress](specs/status.json) and [handoff](docs/build/HANDOFF.md) |
| Review the market research | [Sources and decisions](docs/research/FINDINGS.md) |
| Review design and code | [Brand and UX](docs/build/DESIGN.md), [engineering](docs/build/ARCHITECTURE.md) and [campaign concept](app/assets/rona-campaign.png) |
| Connect seller accounts | [Marketplace playbook](docs/commerce/MARKETPLACES.md), [example file](fixtures/channel-orders.csv) and [ledger examples](docs/commerce/LEDGERS.md) |
| Find any page | [Docs, sorted by what you need](docs/README.md) |
| See what works and what comes next | [Public roadmap](ROADMAP.md) and [changelog](CHANGELOG.md) |
| Contribute | [Rules and standards](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md) |
| Read the company policies | [Drafts, not in force](policies/README.md) |
| Prepare for release | [Cloudflare Free](docs/operations/CLOUDFLARE.md) and [16 acceptance journeys](docs/operations/ACCEPTANCE.md) |

The pilot contains fictional product names, partners, amounts, stock and packaging. The starter is not a licensed product catalogue or a live seller integration. Its CLI harness remains separate from the public web surface. See qa/REVIEW.md in the ZIP for verification scope.
