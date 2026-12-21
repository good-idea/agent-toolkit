---
name: execute-task
description: >
  Scopes a task, then implements directly or routes complex work to the
  orchestrate skill. The executing agent does the work directly.
---

# Execute Task

Use this skill when asked to implement, run, start, or execute a task. It covers orientation, pre-flight decisions, implementation, and hand-off to commit.

**Companion skills:** Load each named skill below from its Pi-advertised absolute `SKILL.md` location, not from this project or a sibling package. If a required companion is not advertised, ask the user to install or enable it and reload Pi; stop the dependent step rather than guessing a path. Resolve bundled references relative to the loaded skill directory.

## Related skills

- `task` skill — canonical rules for task frontmatter, status values, scripts, estimates
- `orchestrate` skill — use instead when the task is large or has multiple independent subtasks
- `plan-task` skill — agree on scope and commit timing before routing
- `select-model` skill — use when spawning sub-agents to pick the right model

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

Use `plan-task` before choosing a route. Reuse an already agreed plan and commit timing; do not repeat the planning interview unless a new material issue needs a decision. Carry the agreed scope, slices, verification, and commit policy into execution or orchestration.

Choose orchestration when parallel independent work or the breadth of the task makes coordination worthwhile; otherwise implement directly. A human-set estimate of 8 or higher requires approved subtask decomposition, but does not by itself require multiple agents.

## Step 3 — Mark in-progress

Before doing any work, follow the `task` skill’s command setup and dprint prerequisites, then update the task status from the consuming project root:

```bash
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/update-task.ts" <NNN> --status=in-progress
```

## Step 4 — Implement

Research implementation details and adapt within the agreed plan. Propose changes and ask before materially expanding scope, changing approach, or moving slice boundaries. Honor the agreed commit timing; plan approval alone does not authorize commits. Preserve verified slice commits rather than squashing them at handoff. Adhere to `CONTRIBUTING.md` conventions:

- Functional, stateless logic where possible
- Explicit naming, small single-purpose functions
- Use existing patterns before introducing new ones

Run relevant checks for each slice before moving to the next; resolve or report failures before proceeding. As you work through subtasks, check them off in the SUBTASK.md file.

## Step 5 — Verify

After implementation, run tests and checks relevant to the changes. Resolve or report failures and any checks not run before handoff.

## Step 6 — Hand off

When implementation is complete and checks pass, summarize:

- What was changed (files, key decisions)
- Any deviations from the original plan and why
- Any open items or follow-up work

When the entire task is ready for closure and the human has approved it, follow the completion guidance in the `task` skill. Ordinary and intermediate commits do not close a task.

## Estimate guardrail

> **Estimates are set only by humans.** `null` means unestimated; never infer a replacement or change it. You may suggest an estimate, but a human must apply it. A human-set Fibonacci estimate of `8` or higher requires subtask decomposition before full planning or execution; a `null` estimate means decide from the task’s actual scope and subtasks instead.
