---
name: execute-task
description: >
  Scopes a task, then implements directly or routes complex work to the
  orchestrate skill. The executing agent does the work directly.
---

# Execute Task

Use this skill when asked to implement, run, start, or execute a task. It covers orientation, pre-flight decisions, implementation, and hand-off to commit.

## Related skills

- [`task` skill](../task/SKILL.md) — canonical rules for task frontmatter, status values, scripts, estimates
- [`orchestrate` skill](../orchestrate/SKILL.md) — use instead when the task is large or has multiple independent subtasks
- [`plan-task` skill](../plan-task/SKILL.md) — agree on scope and commit timing before routing
- [`close-task` skill](../close-task/SKILL.md) — close the entire task after human approval
- [`select-model` skill](../../../packages/select-model/skills/select-model/SKILL.md) — use when spawning sub-agents to pick the right model

## Step 1 — Orient

Read the TASK file and supporting context:

```
read docs/tasks/<NNN-name>/TASK.md
read CONTRIBUTING.md          # coding standards
read AGENTS.md                # agent-specific project rules
```

Also read any subtask files listed in the TASK:

```
find docs/tasks/<NNN-name>/subtasks -name "SUBTASK.md" | sort
```

## Step 2 — Plan, then decide: execute or orchestrate?

Use [`plan-task`](../plan-task/SKILL.md) before choosing a route. Reuse an already agreed plan and commit timing; do not repeat the planning interview unless a new material issue needs a decision. Carry the agreed scope, slices, verification, and commit policy into execution or orchestration.

**Escalate to `orchestrate`** if any of these are true:

- A human-set task `estimate` is 8 or greater
- There are 3 or more independent subtasks that could run in parallel
- The task involves multiple distinct areas of the codebase with no shared state
- You cannot hold the full implementation plan in a single agent context safely

**Continue here (execute directly)** if:

- Task is self-contained and does not have a human-set estimate of 8 or higher
- Subtasks are sequential or tightly coupled
- One agent can comfortably complete the full scope

## Step 3 — Mark in-progress

Before doing any work, update the task status:

```bash
pnpm task:update -- <NNN> --status=in-progress
```

## Step 4 — Implement

Research implementation details and adapt within the agreed plan. Propose changes and ask before materially expanding scope, changing approach, or moving slice boundaries. Honor the agreed commit timing; plan approval alone does not authorize commits. Preserve verified slice commits rather than squashing them at handoff. Adhere to `CONTRIBUTING.md` conventions:

- Functional, stateless logic where possible
- Explicit naming, small single-purpose functions
- Use existing patterns before introducing new ones

Run relevant checks for each slice before moving to the next; resolve or report failures before proceeding. As you work through subtasks, check them off in the SUBTASK.md file.

## Step 5 — Verify

After implementation, run the project's standard checks from the repo root:

```bash
# Type checking
pnpm type-check

# Linting
pnpm lint

# Tests (if applicable)
pnpm test
```

Fix any errors before proceeding. Do not skip checks.

## Step 6 — Hand off

When implementation is complete and checks pass, summarize:

- What was changed (files, key decisions)
- Any deviations from the original plan and why
- Any open items or follow-up work

When the entire task is ready for closure and the human has approved it, use [`close-task`](../close-task/SKILL.md). It is not for ordinary or intermediate slice commits.

## Estimate guardrail

> **Estimates are set only by humans.** `null` means unestimated; never infer a replacement or change it. You may suggest an estimate, but a human must apply it. A human-set Fibonacci estimate of `8` or higher requires subtask decomposition before full planning or execution; a `null` estimate means decide from the task’s actual scope and subtasks instead.
