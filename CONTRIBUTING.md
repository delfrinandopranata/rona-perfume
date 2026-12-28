# Contributing to Rona

These rules hold for everyone who changes this repository, people and Claude alike. Each one follows a published standard, so read the source when a rule here is too short.

| Subject | Standard | In this repository |
|---|---|---|
| Commit messages | [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) | [Commit messages](#commit-messages) |
| Version numbers | [Semantic Versioning 2.0.0](https://semver.org/) | [Version numbers](#version-numbers) and [CHANGELOG.md](CHANGELOG.md) |
| Command line tools | [Command Line Interface Guidelines](https://clig.dev/) | [Command line tools](docs/reference/command-line.md) |
| Docs | [Diátaxis](https://diataxis.fr/) | [Docs](#docs) and [the docs index](docs/README.md) |
| Public roadmap | [GitHub public roadmap](https://github.com/github/roadmap) | [ROADMAP.md](ROADMAP.md) |
| Accessibility | [The A11Y Project checklist](https://www.a11yproject.com/checklist/) | [Accessibility checklist](docs/reference/accessibility.md) |
| Company policies | [Basecamp policies](https://github.com/basecamp/policies) | [policies/](policies/README.md), drafts |
| Conduct | [Contributor Covenant 3.0](https://www.contributor-covenant.org/version/3/0/) | [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) |

`npm run standards` checks what a machine can check: the version number, the changelog, links between files, the docs index and the roadmap. It is part of `npm run check`.

## A change from start to finish

1. Start a branch from `build/platform`, the integration branch. Use Node 24 and run `npm ci`.
2. Write a failing test, then the change. [The handoff](docs/build/HANDOFF.md#conventions) has the code conventions.
3. Go through [the accessibility checklist](docs/reference/accessibility.md) when a screen changes.
4. Add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md) when someone who uses Rona would notice the change.
5. Merge the latest `build/platform` in. Run `npm run check`, `npm run typecheck`, `npm run platform:build`, `npm run platform:gate` and the tests that the change touches.
6. Open the pull request. [Pull requests](docs/build/HANDOFF.md#pull-requests) says how it is merged.

This repository is public. Never commit a credential, a customer's data or a real person's email address.

## Commit messages

```
<type>(<scope>)!: <what changes>

<why, when the first line does not say it>

BREAKING CHANGE: <what stops working, and what to do>
```

- The scope, the `!`, the body and the last line are optional. An empty line stands between the parts.
- Types: `feat` for something new, `fix` for a repaired fault, and `docs`, `test`, `refactor`, `perf`, `style`, `build`, `ci`, `chore` and `revert` for the rest.
- Scopes name an area: `shop`, `staff`, `server`, `channels`, `tools`, `docs`.
- `!` or `BREAKING CHANGE:` marks a change that breaks the public interface below.
- Example: `fix(shop): keep the bag when the language changes`

`npm run standards -- --commits origin/build/platform..HEAD` checks the messages of a branch. Messages from before 28 December 2026 stay as they are.

## Version numbers

The number of Rona is `version` in [package.json](package.json), the same in `package-lock.json`, and the newest one in [CHANGELOG.md](CHANGELOG.md). `npm run standards` compares the three.

SemVer needs a public interface. For Rona it is:

- the commands, reads and record kinds in [the platform contracts](docs/platform/CONTRACTS.md)
- the addresses of shop pages and the customer routes under `/api/v1/shop/`
- the commands and flags of [the command line tools](docs/reference/command-line.md)
- the format of recovery copies and exported files

| Change since the last version | From 1.0.0 on | Before 1.0.0 |
|---|---|---|
| Something in the interface breaks | major, 2.0.0 | minor, 0.28.0 |
| Something new | minor, 1.1.0 | minor, 0.28.0 |
| Only faults repaired | patch, 1.0.1 | patch, 0.27.1 |

- Rona stays below 1.0.0 until a real company sells with it. SemVer leaves the numbers before 1.0.0 free, and the last column is Rona's own rule for them.
- A published round is a version. Whoever prepares the round moves the lines under "Unreleased" to a new heading with the number and date, and sets the number with `npm version <number> --no-git-tag-version`.
- A published version never changes. A repair gets the next number.
- The commit may follow as build metadata, as in `0.27.0+8053b97`. It does not count when versions are compared.

## Docs

Each page serves one need. [Diátaxis](https://diataxis.fr/) names four:

| Kind | Serves | Written as |
|---|---|---|
| Tutorial | learning by doing | a lesson that works every time, step by step |
| How-to guide | reaching a goal | steps for someone who knows the basics |
| Reference | looking something up | dry, complete facts, in the order of the thing described |
| Explanation | understanding | reasons, context and choices |

- [The docs index](docs/README.md) sorts every page by kind. A new page gets a line there, or `npm run standards` fails.
- A page that mixes kinds is split when it is next rewritten. Link to the other kind instead of repeating it.
- Several files are read by tests, tools and running work: `docs/build/HANDOFF.md`, `docs/modules/`, `docs/platform/CONTRACTS.md` and `specs/status.json`. Search for a path before you move a file.

## Roadmap

[ROADMAP.md](ROADMAP.md) is written by `npm run roadmap` from `specs/status.json`, so it can't claim more than the evidence does. `node platform/tools/evidence.ts` writes both. Never edit it by hand.

## Licence

No licence has been chosen for this repository. The Contributor Covenant and the adapted Basecamp policies keep their own licences, named at the end of each file.
