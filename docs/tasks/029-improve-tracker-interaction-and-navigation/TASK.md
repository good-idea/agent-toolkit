---
id: "029"
title: "Improve tracker interaction and navigation"
slug: "improve-tracker-interaction-and-navigation"
type: "enhancement"
status: "open"
estimate: null
milestone: "002-session-tracker-v1"
scope: "session-tracker"
created: "2026-12-22"
updated: "2026-12-22"
---

# Improve tracker interaction and navigation

## Goal after merge

I can capture a tangent without interrupting the agent, browse large trackers without changing focus and archive subjects without losing their history.

**Depends on:** [027](../027-build-the-pi-roam-session-tracker-plugin/TASK.md)

## Explore first

Observe actual use of the CLI overlay and Roam panel. Compare a shallow, busy coding session with a deep research session. Define archive/restore behavior for descendants, focus, return trail, attention, dependency references and agent context before implementation. Record findings, trade-offs and the proposed verification plan before implementation. See [discovery](../../milestones/002-session-tracker-v1/DISCOVERY.md) for rationale, not a prescribed API.

## Requirements and review slices

- [ ] **Capture without chat.** Add a subject under a chosen parent without a model request or steering an active agent. Preserve focus by default and support deliberate switching.
- [ ] **Separate browsing from focus.** Allow inspecting subjects, searching, filtering and returning to focus without mutating navigation history. Make intentional focus changes and returns easy. Keep transient display choices out of work status.
- [ ] **Archive and restore.** Hide inactive subjects from everyday views without deleting content, rewriting completion or incorrectly releasing dependencies. Document and test restoration and the agreed attention policy.
- [ ] **Design per harness.** Optimize CLI for keyboard use, compact counts and unobtrusive overlays. Optimize Roam for side-by-side inspection and direct edits. Evaluate cards/shortcuts where useful; equivalent outcomes matter more than matching controls.
- [ ] **Verify at scale.** Demonstrate both fixtures, compare friction before and after, and document how to use the controls and any differences.

## Boundaries

No new profile system, global dashboard or unrestricted domain redesign. Keep display filtering in adapters unless an actual shared query is needed. Can merge without 028; coordinate projections if it has landed.

## Verification and handoff

- [ ] Demonstrate the goal on `main` plus this task alone, without unmerged follow-ups. Keep Pi CLI usable throughout. Follow the [milestone merge and review rules](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review).
- [ ] Run the relevant automated and integration checks. Prepare [user tests](USER-TESTS.md) for Joseph with actual steps, fixtures, expected results and cleanup; distinguish verified results from pending human checks.
