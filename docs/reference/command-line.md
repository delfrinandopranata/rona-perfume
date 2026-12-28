# Command line tools

Run them from the repository root with Node 24. Each prints its flags and examples with `--help`.

## Tools

| Tool | What it does | Short form |
|---|---|---|
| `tools/serve.mjs` | Serves the pilot shop on this computer | `npm start` |
| `tools/check.mjs` | Checks modules, requirements, status and configuration | `npm run check`, with the tests |
| `tools/standards.ts` | Checks the rules of CONTRIBUTING.md, or commit messages with `--commits <range>` | `npm run standards` |
| `tools/roadmap.ts` | Writes ROADMAP.md | `npm run roadmap` |
| `tools/rehearse.mjs` | Imports a file of marketplace orders twice into a throwaway database | `npm run import:demo` |
| `tools/budget.mjs` | Compares example days with the free plan | `npm run budget` |
| `tools/configure.mjs` | Writes the pilot's `wrangler.jsonc` | |
| `platform/tools/dev.ts` | Local server with fictional data | `npm run platform:dev` |
| `platform/tools/gate.ts` | Release gate | `npm run platform:gate` |
| `platform/tools/rehearse.ts` | Rehearses the deployment on this computer | `npm run platform:rehearse` |
| `platform/tools/deploy.ts` | Publishes the test site | `npm run platform:deploy` |
| `platform/tools/contracts.ts` | Writes docs/platform/CONTRACTS.md | |
| `platform/tools/evidence.ts` | Writes specs/status.json and ROADMAP.md from test logs | |
| `platform/tools/begin.ts` | Writes the first rows of a real company | |
| `platform/tools/owner.ts` | Owner sign-in for the test site | |
| `platform/tools/recovery.ts` | Takes and checks recovery copies | |
| `platform/tools/archive.ts` | Proves, exports and checks the database for old records | |
| `platform/tools/load.ts` | Measures the cost of each request | |
| `platform/tools/share.ts` | Draws the pictures for shared links | |

With `npm run`, flags follow two dashes: `npm run platform:gate -- --json`.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Done, or the check passed |
| 1 | The tool ran and failed, or the check found something |
| 2 | The call was wrong. Nothing was done |

`platform/tools/deploy.ts` does not read flags yet, so it answers neither `--help` nor `--version`. Calling it starts a deployment.

## Rules for a tool

They follow the [Command Line Interface Guidelines](https://clig.dev/). `cli()` in `tools/cli.ts` does the first five, so a new tool calls it before anything else.

1. `-h` and `--help` show what the tool does, with examples first. `--version` shows the version of Rona.
2. An unknown flag is refused, with the closest known one as a suggestion.
3. A wrong call says what is wrong and how the tool is called, on the error stream, and ends with 2.
4. Flags have full names. A single letter is only for a flag that is used often.
5. Words without a flag are for the one thing the tool works on, such as a file.
6. Results go to the standard output. A tool whose answer other programs read takes `--json`, and then prints nothing but JSON.
7. A tool that changes something says what it changed, in one line.
8. `✓` and `✗` mark good and bad, always with words beside them.
9. Before a step that can't be undone, the tool checks everything it can and stops when in doubt. It never needs a prompt to run.
10. Secrets never come from a flag, because other programs can see flags, and are never printed. The recovery key comes from `RONA_RECOVERY_KEY`. The guidelines prefer a file over an environment variable, so set it for the one command only.
11. No tool reports its use to anyone. Wrangler's own reports are switched off.
12. A flag or an output format that others rely on is part of [the public interface](../../CONTRIBUTING.md#version-numbers). Add to it. Removing or renaming one is a breaking change.
