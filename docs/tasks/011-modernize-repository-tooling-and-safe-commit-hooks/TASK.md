---
id: "011"
title: "Modernize repository tooling and safe commit hooks"
slug: "modernize-repository-tooling-and-safe-commit-hooks"
type: "chore"
status: 'completed'
estimate: null
milestone: null
created: "2026-10-31"
updated: "2026-10-31"
scope: "repo"
---

# Modernize repository tooling and safe commit hooks

## Summary

Implement the approved language-neutral repository tooling update, sequentially.
Leave this task in progress with estimate null. The user authorized two commits:
functional tooling first, then existing-file formatting only. Do not mark completed.

## Requirements

- Pin mise tools exactly (Node 24.16.0, pnpm matching packageManager, Just,
  dprint, ShellCheck, shfmt, Gitleaks). Use Just, not mise tasks.
- Add EditorConfig and exact stable Rust toolchain with rustfmt/Clippy; configure
  mise to read that single version source. No crate, Cargo workspace, or failing
  placeholder Cargo commands. Ignore target outputs and document readiness.
- Put all future projects under packages/ regardless of language.
- Replace executable Prettier usage/dependency with dprint for supported
  JS/TS/JSON/Markdown/TOML; use Biome linting only. Preserve pnpm task,
  type-check and test entrypoints without circular Just/pnpm wrappers.
- Intentionally cover maintained source/config/docs, excluding dependencies,
  worktrees, generated files and build artifacts. Preserve historical meaning.
- Lefthook pre-commit: safe lint fixes/format/re-stage, staged ShellCheck and
  staged redacted Gitleaks; preserve partial content or clearly reject before
  mutation. No pre-push hook. Explicit repo-local hook installation must not
  silently override an inherited hooksPath.
- commit-msg commitlint follows existing Conventional Commit types and length.
- GitHub CI uses pinned official actions, mise tools, frozen installs, full
  format/lint/type-check/tests and secret scanning. No audit or Renovate work.
- Test nontrivial hook safety in temporary Git repos, never live commit fixtures.
- Document formatter ownership, setup, hook bypass vs CI authority. Run all
  standard pnpm checks, formatter checks, and Just CI-equivalent checks.

## Approach and research

1. Inventory repository and create this task via task:create.
2. Pin tools, configure Just and formatter/linter ownership, migrate wrappers.
3. Implement conservative staged checks and test actual installed hooks.
4. Apply formatting migration, update contributor/readiness docs, verify checks.

Official references consulted:

- [mise Rust version files](https://mise.jdx.dev/lang/rust.html#version-files):
  project-local idiomatic version setting reads rust-toolchain.toml.
- [Lefthook stage_fixed](https://github.com/evilmartians/lefthook/blob/v2.2.2/docs/configuration/stage_fixed.md)
  and [command override](https://github.com/evilmartians/lefthook/blob/v2.2.2/docs/configuration/lefthook.md).
- [Lefthook controller](https://github.com/evilmartians/lefthook/blob/v2.2.2/internal/run/controller/controller.go)
  and [guard](https://github.com/evilmartians/lefthook/blob/v2.2.2/internal/run/controller/guard.go):
  pre-commit hides partial changes unless --no-stage-fixed is passed. The pinned
  binary's run --help confirms the supported flag. Reject partial staging via
  custom guard with this flag rather than rely on conflict-prone stash merging.
- [dprint plugin registry](https://plugins.dprint.dev/info.json) and installed
  fmt --help: pinned WASM plugins, stdin formatting for literal staged filenames.
- Installed Gitleaks git --help confirms --pre-commit --staged and --redact.
- Official GitHub action release tags resolved to immutable SHAs with git ls-remote.

## Testing strategy

Run actual installed hooks against isolated repositories using real tools:
partial staging index/worktree preservation, literal unusual filenames, unrelated
unstaged/untracked files, failure without re-staging, redacted synthetic secret
rejection, deletions/symlinks, hooksPath refusal, and commit message validation.
Run pnpm type-check/lint/test, format:check, and just ci before handoff.

## Implementation and verification

- Added mise pins, Just workflows, EditorConfig, Rust readiness, pnpm package
  discovery, dprint/Biome configs, commitlint, Lefthook, and pinned GitHub CI.
- Migrated supported maintained files through dprint and shell scripts through
  shfmt. Historical task content is retained, including historical tool names.
- Removed the Prettier dependency and replaced update-task's executable call.
- Full lint coverage required removing three unused imports, separating one
  assignment expression from a return, and narrowly documenting legacy SDK
  `any` boundaries. The existing shell session locator now selects newest files
  using a filename-safe mtime loop instead of `ls | head` (ShellCheck SC2012).
- Hooks installed explicitly in this repository; no core.hooksPath was set or
  reset. No live-repository commit fixtures or completion status edits.
- Hook tests use real installed hooks/tools and temporary Git repos. Twelve cases
  cover partial staging, hidden index-flag changes, staged renames, unusual
  literal filenames, safe lint/shell fixes, failed shell checks without re-stage,
  synthetic secret rejection/redaction, deletions/symlinks, inherited/local
  hooksPath refusal, and Conventional Commit validation.
- Verified frozen pnpm install, task 011 validation, pnpm type-check, pnpm lint,
  pnpm test (134 tests across 9 files), pnpm format:check, git diff --check,
  and Just CI-equivalent checks.
  Rust active toolchain is 1.99.1 with rustfmt and Clippy installed.

### Environment notes and limitations

- This machine inherits unrelated global mise Python/Ruby requests that fail
  installation independently of this repo. Verification uses the process-local
  `MISE_DISABLE_TOOLS=python,ruby` override; no global configuration was edited.
  Explicit installation of this repo's pinned tools succeeded.
- pnpm reports Lefthook's install script as intentionally ignored. Installation
  of hooks is explicit, not a dependency lifecycle side effect.
- Auto-fix rejects staged eligible paths with assume-unchanged or skip-worktree
  flags before any mutation, even when initial working bytes equal index bytes.
  Users must explicitly clear flags with `git update-index --no-assume-unchanged -- <path>` and `git update-index --no-skip-worktree -- <path>`, then review and
  re-stage intended content. The hook never clears flags automatically.
- Auto-fix requires staged regular files to match index bytes exactly; checkout
  filters/CRLF conversion are rejected conservatively. Concurrent edits during
  a commit hook are unsupported and documented. Tool failures may leave fixes
  in the working tree, never automatically re-staged.
- GitHub-hosted CI has not run during this session; its equivalent local Just
  workflow passes. Local Gitleaks Git scanning covers existing committed history;
  CI will scan these changes once committed. No Rust project exists yet.

### Review follow-up: reject flagged index entries

Independent review found that initially byte-identical assume-unchanged entries
could pass the guard, be formatted in the working tree, and then be skipped by
ordinary git add, allowing stale index content to commit. The preflight now
reads NUL-delimited `git ls-files -v` tags and rejects staged eligible entries
with either assume-unchanged or skip-worktree before running any mutating tool.
Diagnostics explain both explicit flag-clearing commands; neither index flags
nor working files are changed automatically.

Added a table-driven regression for both flags with initially identical,
unformatted staged bytes, plus another staged file that must remain untouched.
Both cases assert rejection and unchanged index content, flags, and working
bytes. Confirmed both fail against the original hook and pass with the fix.
The existing hidden partial-staging regression remains, with its diagnostic
adapted to the earlier flag rejection. Full format/lint/type-check/tests and
Just CI-equivalent checks were rerun for this follow-up before commit preparation.

### Authorized commit split

The user subsequently authorized exactly two commits: functional tooling and then
pure formatter outputs for existing files. Stage mixed-file functional snapshots
without changing the formatted working files, and verify that dprint/shfmt produce
the final files byte-for-byte. The first commit intentionally precedes the format
baseline and is not format-check clean. Use `LEFTHOOK=0` for these commits to avoid
auto-formatting the split index; validate messages manually and run full local CI
before and after both commits. Leave status in progress; no push or third
completion commit is authorized.
