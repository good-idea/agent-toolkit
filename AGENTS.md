# Agent Guidelines

Before starting work, orient yourself:

1. Read the relevant `TASK.md` in `docs/tasks/<NNN-name>/`
2. Read `CONTRIBUTING.md` for code style and commit conventions
3. Use package-owned skills for task execution and orchestration, and `packages/pi-cli/select-model/skills/` for model selection

## Skills

See `docs/SKILLS.md` for an overview. When Pi advertises a skill's absolute
location, load that `SKILL.md` rather than a same-named copy in the current
working directory. Resolve bundled paths relative to the loaded skill directory.
Outside Pi, use the repository paths below as a fallback. These loading rules do
not change the current repository or worktree boundaries for project work.

The key starting points:

- **Planning task scope** → `packages/pi-cli/task/skills/plan-task/SKILL.md`
- **Starting a task** → `packages/pi-cli/task/skills/execute-task/SKILL.md`
- **Large / parallel task** → `packages/pi-cli/orchestrate/skills/orchestrate/SKILL.md`
- **Closing an approved task** → `packages/pi-cli/task/skills/task/SKILL.md`
- **Full task lifecycle** → `packages/pi-cli/task/skills/task/SKILL.md`

## CodeMode and classifiers

When available, use CodeMode to batch independent tool calls and filter
large results before returning them to your context. Discover unfamiliar
tools with `searchTools()` and `describeTool()`; MCP tools are callable
through `tools` too. Await all calls and preserve relevant evidence and errors.

For bounded semantic questions—such as relevance, triage, or routing
suggestions—consider Jev through `models.classify()`. Discover authenticated
models with `models.getAvailableOfType("classifier", "typesafe")`.
Use explicit criteria, check `stopReason`, and treat probabilities as
estimates, not guarantees. Prefer deterministic checks for exact conditions.

Classifiers are advisory, not substitutes for tests, user approval, or
open-ended investigation. Use sub-agents when work needs independent
reasoning and context. Start with a simple script or prompt; introduce
a reusable skill or workflow only when repeated use warrants it.

## New Pi packages

For resource placement and project setup, follow the [canonical layout guide](CONTRIBUTING.md#resource-and-project-layout).
When creating a Pi package under `packages/`, automatically register its exposed
resources in the root `package.json` → `pi` manifest as part of implementation.
Follow [CONTRIBUTING.md](CONTRIBUTING.md#pi-package-registration); do not require
users to install each nested package separately or edit their personal Pi config.

## Working in worktrees

If you are running inside a worktree (`worktrees/<NNN>-<slug>/`), work only within this directory. Do not push, merge, or remove the worktree unless explicitly instructed.

## Session tracker versions

When changing tracker behavior visible in Pi (including shared core changes or workflow instructions), bump `packages/pi-cli/session-tracker/package.json` in the same change. See [versioning and log analysis](packages/pi-cli/session-tracker/docs/SESSION-TRACKER.md#versioning-and-log-analysis). Do not bump the snapshot schema for behavior-only changes.

## Checks

Run tests and checks relevant to the changes. For CI-equivalent format, lint,
type-check, fixture hook tests, and redacted secret scanning, run `mise exec -- just ci`
when appropriate or required before review. Use `just format` for formatting;
Biome is lint-only. Do not use Prettier or mise tasks. All new projects, in any
language, belong under `packages/`. See CONTRIBUTING.md before changing hooks;
never silently stage partially staged content or reset global `core.hooksPath`.
