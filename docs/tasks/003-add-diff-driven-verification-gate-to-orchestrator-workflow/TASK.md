---
id: '003'
title: 'Add diff-driven verification gate to orchestrator workflow'
slug: 'add-diff-driven-verification-gate-to-orchestrator-workflow'
type: 'feature'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
---

# Add diff-driven verification gate to orchestrator workflow

## Summary

Add a step to `orchestrate-task` (and/or `execute-task` for non-orchestrated
work) that audits the _actual diff_ — not just the original requirements —
before presenting work as complete, and dispatches follow-up agents to close
machine-verifiable gaps rather than surfacing them directly to the user.

## Context

From the source conversation's motivating example: a component refactor
introduced an animation that wasn't requested, and a transform-origin bug in
that animation shipped because nothing audited "what changed beyond the
explicit requirements" — verification only checked the original ask. The
proposed fix is a verification gate: enumerate what actually changed,
classify how each piece of it was verified (existing tests, new tests,
typecheck, nothing), and — critically — make "verification incomplete"
actionable (send another agent to close the gap) rather than just a note in
the final response.

This depends on Task 002 landing first (the gate needs the durable/scaffolding
vocabulary to reason about what it's looking at), but does not depend on
Tasks 005–007 (decision primitives, testing-taste rubric) — those can improve
the gate later, not block it now.

## Requirements

- [ ] Design and document the verification record shape the gate accumulates
      during a task (changes, requirements, tests added/removed by kind,
      manual-review candidates, unresolved uncertainties) — this can be
      informal (a structured section in the orchestrator's working notes),
      not necessarily a literal file.
- [ ] Add a gate step to `orchestrate-task` that runs after implementation
      and before presenting work as complete:
  - diffs the actual changes against the stated requirements
  - flags changes beyond the original ask as requiring explicit
    verification or manual-review classification (not silently accepted)
  - for gaps that are machine-verifiable (missing test coverage on a
    changed surface, a check that wasn't run), dispatches a follow-up
    agent to close them and re-runs the gate — bounded to avoid infinite
    loops (define a max iteration count)
  - only escalates to the human for things that are genuinely not
    machine-verifiable
- [ ] Run against the Task 001 benchmark task chosen specifically for this
      ("a naive implementation could introduce an unrequested change") plus
      at least one other benchmark task, compared to the Task 001 baseline:
      does the gate catch unrequested surfaces? False-positive rate (does it
      flag intentional, fine changes as gaps)? Token/cost overhead of the
      extra pass(es)?
- [ ] Update `orchestrate-task`'s `SKILL.md` to describe the gate and when it
      runs.

## Approach

- Start from the source conversation's flow diagram: implementation complete
  → diff audit → verification audit (strong evidence / incomplete evidence /
  manual required) → remediation loop → final verification → user.
- Keep the remediation loop's dispatch mechanism consistent with how
  `orchestrate-task` already spawns sub-agents — this should feel like an
  extension of the existing pattern, not a parallel system.
- Bound the loop explicitly (e.g. 2 remediation passes max) and fail open to
  human escalation rather than looping indefinitely on a stubborn gap.

## Sub Tasks

If the gate design and the orchestrator wiring turn out to be substantial
independent pieces of work, split into:

- [ ] Design the verification record + gap classification
- [ ] Wire the gate + remediation loop into `orchestrate-task`

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
