---
id: "025"
title: "Extract the Session Tracker application"
slug: "extract-the-session-tracker-application"
type: "refactor"
status: "in-progress"
estimate: null
milestone: "002-session-tracker-v1"
scope: "session-tracker"
created: "2026-12-22"
updated: "2026-12-22"
---

# Extract the Session Tracker application

## Goal after merge

I can use the existing Pi CLI workflow with WorkItem terminology and run the same tracker application from an ordinary terminal without a Pi installation.

**Depends on:** No earlier v1 task. Use the current `packages/pi-cli/` layout; don’t repeat the repository reorganization.

## Explore first

Inventory consumers, path assumptions, CLI and tool contracts, existing tracker formats and review workflows. Baseline a real Pi CLI session. Check the companion skills and any overlap with [024](../024-clone-session-tracker-state-into-a-new-pi-session/TASK.md); cloning is not a prerequisite. Record findings, trade-offs and the proposed verification plan before implementation. See the [task discovery](DISCOVERY.md) and [milestone discovery](../../milestones/002-session-tracker-v1/DISCOVERY.md) for rationale, not a prescribed API.

## Requirements and review slices

- [x] **First refactor: Patch → WorkItem.** Rename the tracker concept consistently in types, operations, tool names, CLI help, UI, tests and companion guidance. Keep IDs and semantics; leave Git patches and capital-T TASKs alone. Document any aliases or breaking changes.
- [x] **Remove Tuicr.** Remove active support, commands, schema branches, examples and runtime instructions across affected packages. Keep Lumiere working for both working-tree and pinned reviews, including round identity and stale-result protections. Do not reinterpret historical Tuicr state.
- [x] **Extract the application.** Provide a public, independently consumable `packages/session-tracker/` library and standalone CLI. Keep domain operations, validation, deterministic reports, private filesystem snapshots, revision checks, locking and history together; no dependency on Pi CLI, Roam, Durable or a model provider.
- [x] **Keep the adapter live.** Update `packages/pi-cli/session-tracker/`, root registration, workspace/build tooling and consumers alongside extraction. Session resolution, native tools, overlay, navigation and footer must work against the same tracker as the CLI. Test independent package consumption without harness dependencies.
- [x] **Explain the boundary in both packages.** TASKs are collaborative, Git-backed specifications and artifacts. The tracker is disposable session memory: subjects, concrete steps, detours, decisions and next actions. Neither status nor initialization grants permission. Explain unsupported snapshots and safe recovery on a copy.

## Boundaries

No config framework, new autonomy, Roam integration or UI redesign. Coding-specific rules may remain temporarily. Do not silently reset or mutate unsupported data; no migration framework.

## Verification and handoff

- [x] Demonstrate the goal on `main` plus this task alone, without unmerged follow-ups. Keep Pi CLI usable throughout. Follow the [milestone merge and review rules](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review).
- [x] Run the relevant automated and integration checks. Prepare [user tests](USER-TESTS.md) for Joseph with actual steps, fixtures, expected results and cleanup; distinguish verified results from pending human checks.
