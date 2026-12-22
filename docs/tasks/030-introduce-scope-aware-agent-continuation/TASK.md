---
id: "030"
title: "Introduce scope-aware agent continuation"
slug: "introduce-scope-aware-agent-continuation"
type: "feature"
status: "open"
estimate: null
milestone: "002-session-tracker-v1"
scope: "session-tracker"
created: "2026-12-22"
updated: "2026-12-22"
---

# Introduce scope-aware agent continuation

## Goal after merge

With explicit opt-in I can let the agent continue through agreed work and small necessary discoveries without repeatedly saying “continue”, while retaining control of scope, decisions and restricted actions.

**Depends on:** [028](../028-improve-session-awareness-and-context-recovery/TASK.md)

## Explore first

Inspect actual CLI and Roam lifecycle and cancellation hooks. Prototype stop behavior first. Compare deterministic checks, instructions alone and an optional bounded classifier on labeled cases. Agree on limits, rollout and safe fallback per harness before enabling automation. Record findings, trade-offs and the proposed verification plan before implementation. See [discovery](../../milestones/002-session-tracker-v1/DISCOVERY.md) for rationale, not a prescribed API.

## Requirements and review slices

- [ ] **Preserve agreement.** Record the agreed objective, relevant limits and provenance separately from agent-discovered work. Never let newly added WorkItems silently widen the agreement. Show why a discovery is relevant and distinguish it from the original plan.
- [ ] **Separate decisions.** Evaluate recorded readiness deterministically. Assess scope separately (necessary, expansion, uncertain); preserve evidence and allow correction. Authorization is independent. Hard constraints, explicit stops and review gates always win.
- [ ] **Evaluate classification.** Test representative additions, creep and ambiguity against a baseline. Report errors, interruptions, cost and latency. If a classifier is used, check availability, completion and uncertainty. Never infer consent from probability; missing or inconclusive results must not broaden execution.
- [ ] **Bound continuation.** Keep passive tracking as default. Support assisted suggestions and explicitly enabled continuation of an ongoing run where safe. Respect stops, direction changes, questions, and disabled mode. Stop on completion, no progress, repeated failures or agreed execution/cost limits. No self-restarting loops.
- [ ] **Handle interruptions.** Park unrelated ideas; request human decisions only where necessary and continue permitted independent work. Reassess downstream work when a prerequisite reopens. Never treat tracker state as commit, deployment or purchase authorization.
- [ ] **Verify both harnesses.** Demonstrate supported behavior in each; document gaps and offer a non-executing fallback where safe continuation is not available. Include adversarial stop/permission tests and a real-usage evaluation.

## Boundaries

No scheduler, autonomous project manager, implicit permissions or mandatory model provider. Do not depend on 029. Keep existing TASK and review workflows authoritative.

## Verification and handoff

- [ ] Demonstrate the goal on `main` plus this task alone, without unmerged follow-ups. Keep Pi CLI usable throughout. Follow the [milestone merge and review rules](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review).
- [ ] Run the relevant automated and integration checks. Prepare [user tests](USER-TESTS.md) for Joseph with actual steps, fixtures, expected results and cleanup; distinguish verified results from pending human checks.
