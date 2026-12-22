---
id: "026"
title: "Introduce Tracker Configs and Extensions"
slug: "introduce-tracker-configs-and-extensions"
type: "feature"
status: "open"
estimate: null
milestone: "002-session-tracker-v1"
scope: "session-tracker"
created: "2026-12-22"
updated: "2026-12-22"
---

# Introduce Tracker Configs and Extensions

## Goal after merge

I can configure general, coding and research workflows in TypeScript without editing core code. The current coding workflow retains its safeguards.

**Depends on:** [025](../025-extract-the-session-tracker-application/TASK.md)

## Explore first

Classify existing rules as facts, deterministic judgments or instructions. Trace who owns review, worker and navigation information. Demonstrate which operations need machine enforcement versus guidance. Propose the smallest useful config contract. Record findings, trade-offs and the proposed verification plan before implementation. See [discovery](../../milestones/002-session-tracker-v1/DISCOVERY.md) for rationale, not a prescribed API.

## Requirements and review slices

- [ ] **Identify the configuration.** Persist originating harness, config ID and semver `version` at initialization, distinct from storage format. Check them before mutations, including via standalone CLI. Fail clearly and non-destructively for wrong harness, unavailable/incompatible config or invalid state. Adding an unrelated config must not invalidate a session.
- [ ] **Compose with ordinary modules.** Support one developer-authored config assembled from reusable Tracker Extensions, which may know each other. A general tracker works with no specialized behavior. Allow optional session, thread and WorkItem JSON, from free-form to validated to command-managed. Preserve unrelated data and reject direct edits that bypass safeguards.
- [ ] **Share operations.** Make command input contracts, descriptions and validation reusable by adapters. Validate transitions under the existing lock. Handle stale-sensitive edits without losing another writer’s data.
- [ ] **Explain evaluation.** Centralize actionable, effective completion for dependencies, human attention and machine-readable reasons. Combine extra constraints without waiving core invariants. Reports, tools and display must agree; distinguish a technical block from a human decision.
- [ ] **Contribute agent guidance.** Support short instructions, state-derived context and references to external skills; expose relevant guidance in Pi CLI. Missing skills block dependent actions, not reading the tracker. Leave automatic lifecycle delivery to 028.
- [ ] **Keep coding specific.** Preserve verified Squire identities, Lumiere handoff matching, supersession, dependency safety and outcomes. Keep dispatch and viewer operation external. Move tracker-specific glue out of otherwise independent skills as appropriate. Test stale rounds and reopened work.
- [ ] **Teach configuration.** Ship general, existing coding and small research examples. Document selection, authoring, semver examples for people and agents, and recovery by copying and inspecting JSON. Add deferred questions from DISCOVERY.md to the application’s QUESTIONS.md.

## Boundaries

No runtime discovery, plugin marketplace, migration system or generic workflow engine. No need for a separate extension per tool or production PhD/budgeting applications.

## Verification and handoff

- [ ] Demonstrate the goal on `main` plus this task alone, without unmerged follow-ups. Keep Pi CLI usable throughout. Follow the [milestone merge and review rules](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review).
- [ ] Run the relevant automated and integration checks. Prepare [user tests](USER-TESTS.md) for Joseph with actual steps, fixtures, expected results and cleanup; distinguish verified results from pending human checks.
