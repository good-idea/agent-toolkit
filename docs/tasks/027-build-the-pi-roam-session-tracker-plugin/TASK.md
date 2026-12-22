---
id: "027"
title: "Build the Pi Roam Session Tracker plugin"
slug: "build-the-pi-roam-session-tracker-plugin"
type: "feature"
status: "open"
estimate: null
milestone: "002-session-tracker-v1"
scope: "session-tracker"
created: "2026-12-22"
updated: "2026-12-22"
---

# Build the Pi Roam Session Tracker plugin

## Goal after merge

I can install one Roam plugin, choose different defaults for different workspaces and use a private, interactive tracker alongside each conversation.

**Depends on:** [026](../026-introduce-tracker-configs-and-extensions/TASK.md)

## Explore first

Verify the installed Roam plugin, permissions, settings inheritance, worker lifecycle, storage location and packaging APIs. Prototype one session-local read/write from agent and panel. Identify which CLI-specific integrations have meaningful equivalents. Record findings, trade-offs and the proposed verification plan before implementation. See [discovery](../../milestones/002-session-tracker-v1/DISCOVERY.md) for rationale, not a prescribed API.

## Requirements and review slices

- [ ] **Install independently.** Create a documented plugin under `packages/pi-roam/` using the shared application without installing Pi CLI. Preserve CLI package discovery and behavior.
- [ ] **Bind state safely.** Explicit opt-in; viewing absent state never initializes it. Bind a private local store to the originating Roam session and harness. Enforce access for people and agents, including subagents. Never expose arbitrary trackers by path or share a live tracker across sessions.
- [ ] **Choose a config.** Offer multiple developer-defined configs in one plugin. Use workspace defaults and session overrides at initialization. Persist selection; changing defaults or moving a session never reinterprets its tracker. Report missing/incompatible configs clearly.
- [ ] **Expose tools.** Support equivalent general operations and enabled config commands, schemas and guidance. Document how shared instructions and harness-specific skill discovery work without relying on CLI package loading.
- [ ] **Build a side panel.** Show deterministic hierarchy, WorkItems, focus, return trail, next actions, full/actionable/attention views and reasons. Support basic editing. Refresh both directions, detect stale edits and survive restart without sending a chat message.
- [ ] **Compare harnesses.** Document parity, installation, unsupported integrations and a verification matrix for CLI and Roam.

## Boundaries

No cross-device sync, project-wide tracker, Durable storage, automatic execution or advanced navigation. Use small illustrative configs, not full domain apps.

## Verification and handoff

- [ ] Demonstrate the goal on `main` plus this task alone, without unmerged follow-ups. Keep Pi CLI usable throughout. Follow the [milestone merge and review rules](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review).
- [ ] Run the relevant automated and integration checks. Prepare [user tests](USER-TESTS.md) for Joseph with actual steps, fixtures, expected results and cleanup; distinguish verified results from pending human checks.
