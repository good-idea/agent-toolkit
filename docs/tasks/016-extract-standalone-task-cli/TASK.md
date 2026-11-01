---
id: "016"
title: "Extract standalone task CLI"
slug: "extract-standalone-task-cli"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-10-31"
updated: "2026-10-31"
---

# Extract standalone task CLI

## Summary

Extract the existing task scripts into an isolated workspace package exposing a global `task` executable. Require explicit project-local TOML configuration and keep the core concerned with reading, writing, editing, and validating task Markdown. Delegate project automation, including task-document commits, to optional configured hooks.

## Context

Consumers currently need the toolkit checkout's `tsx` and script paths. Task storage varies by project: some projects commit tasks and others deliberately leave them untracked. Neither Git commit policy nor consuming-project package-manager/formatter dependencies belong in document operations.

The unused web project was removed before this task. The repository retains an empty pnpm workspace configuration. Extend it with an independently usable `packages/task` package with its own manifest, dependencies, tests, build, and `bin`, while preserving root skills/extensions.

The user uses asdf to select Node versions across projects. A global command must not assume that the Node installation used to link it remains the active one.

## Requirements

### Workspace and executable

- [ ] Add `packages/task` to the pnpm workspace, with its own package manifest and `task` bin. Keep task-specific dependencies isolated from unrelated toolkit functionality.
- [ ] Provide `task create "Task title" --type=feature`, `task list`, `task update`, `task validate`, and `task validate-all`, retaining applicable existing flags.
- [ ] Prefer built JavaScript and a Node shebang so consuming projects need neither TypeScript execution tooling nor pnpm dependencies. Runtime dependency resolution must be package-local.
- [ ] Document build/link/install steps, the supported Node range, and possible command-name collisions with other tools named `task`.
- [ ] Verify and document asdf behavior: active project Node selection, unsupported/missing Node versions, global-bin PATH location, and whether relinking or `asdf reshim` is necessary for the chosen installation method. Avoid hardcoded version-specific Node paths; distinguish Node-owned global installations from a stable pnpm global-bin location.
- [ ] Preserve existing root task commands as compatibility wrappers where practical; route them through the same implementation and configuration rather than maintaining two cores.

### Required project configuration

- [ ] Require `.config/task.toml` containing a schema version and an explicit nonempty `tasksDir`. There is no implicit `docs/tasks` or global fallback for task storage.
- [ ] Resolve configured paths relative to the project root (the parent of `.config`), not the invocation directory or the config directory.
- [ ] Discover configuration upward from the invocation directory, stopping at the nearest repository boundary, including Git worktrees. Support non-Git projects and avoid accidentally inheriting an outer repository's config.
- [ ] Missing or invalid configuration fails with actionable diagnostics before document mutations or hooks.
- [ ] Add `task config` to prompt for the required directory, plus `task config --tasks-dir <path>` for noninteractive setup. It works without existing config, targets the repository root when available and otherwise the current directory, and does not silently overwrite existing config or enable hooks.
- [ ] Use a real TOML parser and validate configuration. Document the future global-config location (`$XDG_CONFIG_HOME/task/config.toml`, normally `~/.config/task/config.toml`); defer global preference/hook inheritance until its merge semantics are designed.
- [ ] Add explicit configuration for this repository during migration.
- [ ] Allow an optional project template path and provide a tool-neutral bundled template. Do not require copying the toolkit's template into each project.

Example project configuration:

```toml
version = 1
tasksDir = "planning/tasks"

[[hooks.afterWrite]]
name = "commit-task-document"
run = "./scripts/commit-task-document"
```

### Optional hooks, not built-in project policy

- [ ] Implement a generic `afterWrite` hook for actual successful, validated mutations. Read/list/validate operations and no-op writes must not trigger it.
- [ ] Keep Git staging, committing, message generation, formatter selection, notifications, and implementation lifecycle policy out of the document core. A project-owned hook script handles any task-document commit; projects without that hook do not commit automatically.
- [ ] Supply structured JSON context on stdin: operation, project root, task directory, changed files (including old/new paths when relevant), task IDs, and changed fields when applicable. Do not interpolate task content into shell commands.
- [ ] Execute named hooks sequentially in configuration order from the project root, with explicit trust required before executing repository-defined commands. Changed hook definitions invalidate prior approval; noninteractive execution must not silently grant trust.
- [ ] Support `--no-hooks`. On hook failure, return a nonzero exit code and clearly distinguish a completed document write from failed automation; do not imply rollback or automatically retry the mutation.
- [ ] Document that direct editor/agent file edits do not invoke hooks. Do not introduce file watching.
- [ ] Provide opt-in hook examples for formatting and committing only the intended task documents, addressing unrelated staged changes and avoiding broad `git add -A`. No hook is enabled by default.

### Document core and migration

- [ ] Separate CLI arguments/output, config resolution, document/schema logic, filesystem operations, and hook execution. Pass resolved paths explicitly rather than computing global roots at module-import time.
- [ ] Remove the unconditional `pnpm exec prettier` call in `scripts/tasks/update-task.ts`; valid core serialization must not require consumer tooling.
- [ ] Replace the handwritten YAML frontmatter parser with a real parser; verify quoted/escaped values round-trip correctly. Define preservation behavior for comments, unknown fields, and Markdown body content.
- [ ] Protect creation from overwriting existing documents and duplicate-ID allocation races; explicitly define supported ID limits rather than silently failing after three-digit allocation.
- [ ] Define title-update behavior for the document heading, and clarify selected-document versus whole-directory duplicate-ID validation.
- [ ] Do not suppress permission or other unexpected filesystem errors when discovering subtasks.
- [ ] Remove placeholder-specific cleanup from template rendering where a clean template suffices; keep Pi-specific session/postmortem guidance in project templates or skills.
- [ ] Do not expose the current `fix-order` script unchanged. It repairs duplicate IDs by renaming directories, can invalidate links, and writes before renaming. Either defer it with a documented migration path or separately design an explicit repair operation with preview, collision protection, and partial-failure/reference warnings.
- [ ] Update task-related skills and documentation to discover configured paths and use the CLI. Remove unconditional task-document commit instructions that would duplicate configured hooks; retain human approval, implementation commits, verification, and PR workflow in skills rather than in the CLI.
- [ ] Keep existing human-owned estimates and approval requirements intact. This extraction must not make the CLI an implementation orchestrator.

## Existing code audit

- `scripts/tasks/shared.ts`: mixes schemas, parsing, CLI arguments, filesystem access, and an import-time `process.cwd()` task root.
- `scripts/tasks/node-adapter.ts`: hardcodes the template path; task writes are not exclusive; allocation scans existing IDs without concurrency protection.
- `scripts/tasks/update-task.ts`: writes directly, invokes consumer-side pnpm/Prettier, and updates title metadata without the heading.
- `scripts/tasks/create-task.ts`: displayed creation path also hardcodes `docs/tasks`.
- `scripts/tasks/app.ts`: useful existing operation/adapter split, but template rendering has placeholder-specific cleanup; duplicate detection only covers loaded documents.
- `scripts/tasks/fix-order.ts`: mutating repair behavior needs special treatment rather than a simple CLI alias.
- Existing scripts contain no Git commit implementation. Task-document commit coupling lives in `.agents/skills/task/SKILL.md` and `.agents/skills/commit-task/SKILL.md`; related execution instructions hardcode storage paths too.

## Approach

1. In a fresh Worktrunk worktree, inspect existing scripts/tests and workspace consumers. Confirm package naming, supported Node versions, config initialization/discovery, hook trust storage, and Markdown preservation guarantees before implementation.
2. Extend the workspace and establish the isolated package/build/bin. Keep the existing scripts available until compatibility wrappers can replace them.
3. Extract and harden document operations, then add required TOML configuration and `task config`.
4. Add the generic hook boundary and explicit trust handling. Supply examples rather than built-in Git or formatter behavior.
5. Migrate this repository's configuration, scripts, skills, and documentation; verify external-project use and asdf behavior.
6. Run package tests and the repository's standard checks; obtain human approval before completion.

This is multi-area work: use the orchestration/model-selection skills and split independently reviewable work as appropriate. The estimate remains human-owned and unset; create linked subtasks when execution planning establishes the boundaries.

## Testing strategy

- CLI integration tests from outside the toolkit checkout and from nested project directories, including paths with spaces.
- Required/malformed/missing config; non-Git roots; nested repositories; worktree boundaries; explicit directory selection; safe config initialization.
- Built/bin smoke tests with package-local dependencies and no consumer `tsx`, pnpm, or Prettier requirement.
- Document round trips, quotes/escapes, body preservation, collision/no-overwrite guarantees, concurrent creation, ID boundaries, and permission failures.
- Hook context/order/trust, changed definitions, bypass, no-op/read-only behavior, and write-success/hook-failure diagnostics.
- Temporary-repository hook examples covering intended task files and unrelated staged changes; never use the working repository as a commit test fixture.
- Manual or automated checks across supported asdf-selected Node versions, recording PATH and link behavior.
- Regression checks for root consumers. Before committing, run `pnpm type-check`, `pnpm lint`, and `pnpm test`.

## Out of scope

Global hook inheritance, a full lifecycle/workflow engine, file watching, built-in Git commits, worktree creation/merging, implementation execution, automatic completion approval, and publishing the package to a registry. This planning change creates the task only; implementation begins in a fresh worktree.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
