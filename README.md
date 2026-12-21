# Agent Toolkit

Shared agent skills, pi extensions, and repository task tooling.

## Setup

Install [mise](https://mise.jdx.dev/getting-started.html), then from this checkout:

```sh
mise trust
mise install
mise exec -- just install
mise exec -- just hooks
mise exec -- just ci
```

Activate mise in your shell to omit `mise exec --`. Tools are pinned in
`mise.toml`; Rust has a single version source in `rust-toolchain.toml`.
No global Git configuration is changed. Hook installation is explicit, not a
package-install side effect, and refuses an existing `core.hooksPath`.

## Commands

`just` lists the language-neutral workflows: `format`, `format-check`, `lint`,
`type-check`, `test`, `secrets`, and `ci`. Just orchestrates; mise selects tool
versions, not tasks. Existing `pnpm task:*`, `pnpm type-check`, `pnpm lint`,
`pnpm test`, and format commands remain available (inside the mise environment).

See [CONTRIBUTING.md](CONTRIBUTING.md) for formatting ownership, hooks and CI,
and [packages/task/docs/TASKS.md](packages/task/docs/TASKS.md) for task authoring.

## Pi toolkit

After setup, run `pi install .` from the stable toolkit checkout once to load its
skills, prompts, and extensions across projects. See [Skills](docs/SKILLS.md)
for discovery, review workflows, and adding skills.

### Background workers

For [orchestration](packages/orchestrate/skills/orchestrate/SKILL.md), run Pi in tmux with
[Worktrunk](https://worktrunk.dev/) (`wt`) available for parallel writers. Install
[Squire](https://github.com/gvanderclay/pi-squire) and its mail transport once:

```sh
pi install npm:pi-session-mail
pi install npm:pi-squire
```

Expose [worker.md](packages/orchestrate/agents/worker.md) in Pi's user agents
directory (default `~/.pi/agent/agents/`) by copying or linking the file unless
the directory already points here. Squire agents are not Pi package resources.
Check existing definitions and replace any symlink targeting the former
`agents/worker.md` with a link to `packages/orchestrate/agents/worker.md`,
or copy the file instead. Alternatively, place a copy or link in a trusted
project's `.pi/agents/worker.md`, which overrides the user file.
Run `/reload`, then `/delegate-doctor` to check tmux, the roster and mail
handlers. This preflight doesn't test window creation or result delivery.
The worker stays open after reporting its result for follow-ups. It excludes
`mcp__*` so inherited tool names do not exceed tmux’s command size limit.
MCP tools remain available to the orchestrator.

For [live reviews](packages/review/skills/request-user-review/SKILL.md), use Lumiere and
`sesh` on the same tmux server as Pi and enable `npm:@aduverger/pi-lumiere`
in Pi before launching workers. A comment goes to the attached agent. Prefix
it with `@orchestrator` for the parent’s answer or `@both` for both perspectives
in one reply. The agents consult via Session Mail; Lumiere itself attaches to
one agent at a time.

## Package catalog

- [clarify](packages/clarify/README.md) — Clarify a request with a reusable prompt.
- [goal](packages/goal/README.md) — Schedule goal check-ins in Pi.
- [how-i-built-it](packages/how-i-built-it/README.md) — Turn Pi sessions into a build write-up.
- [interview-me](packages/interview-me/README.md) — Facilitate a reflective interview.
- [orchestrate](packages/orchestrate/README.md) — Coordinate delegated work and background workers.
- [pi-tmux-name](packages/pi-tmux-name/README.md) — Name generic tmux windows from Pi user intent.
- [pi-wakatime](packages/pi-wakatime/README.md) — Track Pi activity with WakaTime heartbeats.
- [review](packages/review/README.md) — Request agent or human review.
- [select-model](packages/select-model/README.md) — Select and guard models for delegated work.
- [session-info](packages/session-info/README.md) — Inspect session metadata and usage.
- [session-tags](packages/session-tags/README.md) — Initialize and manage session tags.
- [session-tracker](packages/session-tracker/README.md) — Track session threads, patches, and reviews.
- [shareable-pi-config](packages/shareable-pi-config/README.md) — Choose where to maintain shared Pi configuration.
- [task](packages/task/README.md) — Create, plan, execute, and validate tasks.
- [tmux-theme](packages/tmux-theme/README.md) — Match Pi’s theme to tmux.
- [usage](packages/usage/README.md) — Inspect provider usage and limits.
- [writing-for-agents](packages/writing-for-agents/README.md) — Write and audit agent instructions.
- [writing-good-tests](packages/writing-good-tests/README.md) — Design high-value automated tests.

## Project layout and Rust readiness

All **new projects**, regardless of language, belong under `packages/<name>/`.
Shared scripts remain at the root. pnpm discovers JS
packages under `packages/*`; non-JS projects need no `package.json`.

Rust is pinned to stable 1.99.1 with rustfmt and Clippy. mise reads
`rust-toolchain.toml` via its project-local idiomatic-version-file setting; do
not duplicate the Rust pin in `mise.toml`. This is readiness only: there is no
Rust crate, Cargo workspace, or Cargo build/check command yet. When a real Rust
project is approved, add it under `packages/`, decide workspace membership, and
add rustfmt/Clippy/build/tests to Just and CI in the same change. Root and nested
`target/` artifacts are ignored now.
