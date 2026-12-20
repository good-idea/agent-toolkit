---
id: "001"
title: "Add named trackers within a session"
type: "enhancement"
status: "open"
---

# Subtask: Add named trackers within a session

## Summary

Add an explicit `--tracker NAME` option to session-tracker CLI commands so an orchestrator can deliberately maintain separate trackers within the current session. This is deferred follow-up work, not part of the MVP implementation in task 019.

## Context and dependency

Implement only after the MVP's storage and CLI behavior is established. The default tracker behavior remains unchanged. A named tracker is an isolated view of work in the same session, not a nested tracker or a cross-session coordination mechanism.

## Requirements

- [ ] Support explicit `--tracker NAME` on relevant CLI commands to create, read, update, report, and resume a named tracker within the current session. Without the option, every command continues to use the existing default tracker.
- [ ] Validate names against a documented safe character set and length; reject empty, malformed, traversal-like, or otherwise unsafe names before any filesystem access or mutation.
- [ ] Keep each named tracker's snapshot, event history, and lock isolated from the default tracker and every other named tracker. Preserve existing atomicity, failure visibility, and locking guarantees independently per tracker.
- [ ] Scope all tracker paths to the current session. Never resolve a named tracker across sessions, traverse into nested trackers, or automatically aggregate records/events across trackers.
- [ ] Do not make tracker selection sticky or implicit. Every operation on a named tracker must explicitly provide `--tracker NAME`; omitting it targets the unchanged default.
- [ ] Provide deliberate recovery/resume for a named tracker and a manual outcome summary that can be recorded without merging trackers or automatically changing another tracker's focus/state.
- [ ] Link the named-tracker guidance from the main session-tracker workflow guide and document the default-vs-named behavior, isolation, recovery, and manual summary workflow.

## Acceptance tests

- [ ] CLI tests prove omitted `--tracker` still reads and mutates only the default tracker, and explicit names target only the selected tracker.
- [ ] End-to-end storage tests prove two named trackers and the default tracker have distinct snapshots, events, and locks; updates and lock contention in one do not affect the others.
- [ ] Tests prove a named tracker can be deliberately resumed and manually summarized, while no implicit selection, nested traversal, or automatic aggregation occurs.
- [ ] Tests prove malformed and traversal-like names are rejected without creating, reading, or modifying files outside the current session; the same name in different sessions remains isolated.
- [ ] Run the repository's relevant type-check, lint, and test checks, including the new CLI and storage tests.

## Implementation

Keep tracker identity explicit at the CLI boundary and pass a validated identity into the existing storage/reporting paths. Derive paths only from the current session directory and validated name; do not introduce implicit process/session selection state. Add focused documentation and tests for isolation and recovery.

## Files to Update

- `packages/session-tracker/` - Add explicit named-tracker selection, isolated storage/history/locking, and tests.
- `docs/SESSION-TRACKER.md` - Document named trackers and link the follow-up workflow.
