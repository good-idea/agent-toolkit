---
name: plan-task
description: >
  Find and follow project planning instructions for task work. Fill missing
  planning steps only when the project lacks them; reuse approved plans.
---

# Plan a task

Read the request, applicable worktree `AGENTS.md` and `docs/TASKS.md` when
present before choosing tools. Follow linked project guidance, read the task,
milestone and listed subtasks, and check related work. Use the Pi-advertised
`task` skill for workflow discovery and compatible bundled defaults when
needed. Respect human-owned estimates and the applicable decomposition rules;
don't add fields or infer an estimate. Approved subtasks can run sequentially.

A project pointer back to this skill is routing, not another workflow.
Don't reload yourself. Apply local constraints and use the defaults below
for uncovered steps.

If the checkout provides a planning workflow, use it instead of the fallback
below. Carry its decisions, scope, checks and permissions into execution.
Don't restart an interview, turn a suggestion into a requirement, or treat
plan approval as commit authority. Stop after a planning-only request.

## Fallback for missing planning guidance

Start from decisions already made. If the request or task establishes the
direction, boundaries and checks, proceed within the requested scope without
another interview or plan document. A planning-only request stops at the plan.

- For small, obvious work, give a brief scope preview. For an unknown cause,
  bound the investigation and use its findings to plan the change.
- For meaningful trade-offs, investigate enough to compare two or three real
  approaches and recommend the smallest complete one. Don't invent alternatives.
  Ask only about material uncertainty, using `ask_user` if available or a
  direct question otherwise.
- Describe outcomes, non-goals, reviewable slices and project-specific checks.
  Separate preparatory refactoring from behavior changes where practical.
  Leave implementation details flexible within the agreed boundaries.
- Preserve explicit commit instructions, including no commits. When commits
  are expected but timing is unclear, ask once whether to commit verified
  slices or wait for approval. Plan approval alone doesn't authorize commits.

Carry the agreed scope, verification and permissions into execution. Revisit
them before materially changing direction or slice boundaries. Work directly
unless delegation is required or worthwhile and available. Use personal
companions from their Pi-advertised paths only for the chosen route.
