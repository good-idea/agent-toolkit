---
id: "028"
title: "Improve session awareness and context recovery"
slug: "improve-session-awareness-and-context-recovery"
type: "enhancement"
status: "open"
estimate: null
milestone: "002-session-tracker-v1"
scope: "session-tracker"
created: "2026-12-22"
updated: "2026-12-22"
---

# Improve session awareness and context recovery

## Goal after merge

After a break or compaction I can see where I left off without a model call, and the agent can resume agreed work without a reconstructed plan.

**Depends on:** [027](../027-build-the-pi-roam-session-tracker-plugin/TASK.md)

## Explore first

Inspect installed lifecycle hooks for both harnesses. Compare what can be delivered before requests, on startup, after compaction and after external edits. Measure representative context sizes and identify fallbacks rather than assuming identical hooks. Record findings, trade-offs and the proposed verification plan before implementation. See [discovery](../../milestones/002-session-tracker-v1/DISCOVERY.md) for rationale, not a prescribed API.

## Requirements and review slices

- [ ] **Build shared projections.** Provide a deterministic resume view showing focus, current work, next steps, outstanding decisions, actionable work, parked topics and return trail. Label recorded state versus verified facts. Keep the human view available offline from the model.
- [ ] **Separate guidance.** Share behavioral rules and config contributions, including external skill references. Document where each harness discovers or receives its specific instructions and how missing tools are handled. Do not duplicate long skills in every request.
- [ ] **Integrate both harnesses.** Deliver a stable, bounded, relevant working context on supported request and recovery paths. Reconcile current revision after external edits and compaction; avoid duplicate initialization and stale summaries. Report unavailable state, do not fabricate it.
- [ ] **Revalidate.** Guide agents to inspect affected downstream work when reopening prerequisites, to verify stale facts and to recover the actual agreed scope before proceeding. An agent must not silently infer authorization from a next action.
- [ ] **Measure and document.** Compare long, interrupted and compacted sessions in CLI and Roam. Report context size, refresh behavior, limitations and cost; provide recovery steps where automatic delivery is unavailable.

## Boundaries

No autonomous continuation, extra model calls to build status, dependency-generation engine or requirement to inject the complete tracker.

## Verification and handoff

- [ ] Demonstrate the goal on `main` plus this task alone, without unmerged follow-ups. Keep Pi CLI usable throughout. Follow the [milestone merge and review rules](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review).
- [ ] Run the relevant automated and integration checks. Prepare [user tests](USER-TESTS.md) for Joseph with actual steps, fixtures, expected results and cleanup; distinguish verified results from pending human checks.
