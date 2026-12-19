---
name: orchestrate
description: >
  Orchestrate focused patches, including research or discovery patches; load the
  Pi-advertised session-tracker skill before planning or dispatching tracked
  patches, not a cwd copy. Use for large or parallel work, not a one-off helper
  or reviewer. Don't reload while these instructions remain in context.
---

# Orchestrate

Use this skill when a piece of work is too large or too parallel to execute in a single agent. Read it when choosing to orchestrate, then reuse it while its instructions remain in context; don't reread it for each dispatch. The orchestrating agent **plans, dispatches, collects, and synthesizes** — it does not write source code or edit files itself.

## When to use

Escalate to orchestration if any of these are true:

- The work splits into 3+ pieces that can progress independently
- It spans multiple subsystems, packages, or layers
- A single agent's context would be swamped by the required reading
- A task has a human-set estimate of 8 or greater

Otherwise, do the work directly. A one-off research, review, or verification agent is not by itself a reason to orchestrate.

## Related skills

- [`task` skill](../task/SKILL.md) — task rules when the work is driven by a TASK file
- [`execute-task` skill](../execute-task/SKILL.md) — direct execution for simpler work
- [`plan-task` skill](../plan-task/SKILL.md) — agree on scope and commit timing before routing
- [`close-task` skill](../close-task/SKILL.md) — full task closure after human approval
- [`select-model` skill](../../packages/select-model/skills/select-model/SKILL.md) — reuse its instructions if already in context

## Step 1 — Orient

Read everything needed to plan before dispatching anything:

- The request, specification, or TASK being implemented
- Repository conventions such as `AGENTS.md`, `CONTRIBUTING.md`, and relevant local READMEs
- The actual code in the areas to be touched — enough to scope the work, not to implement it

Use [`plan-task`](../plan-task/SKILL.md) to agree on direction before deciding to orchestrate. Reuse an already agreed plan and commit timing; do not repeat the planning interview unless a new material issue needs a decision. If context is thin, dispatch a read-only research agent such as `Explore` first and wait for its findings.

If you are the primary orchestrator coordinating individually tracked patches,
load the [session-tracker skill](../../packages/session-tracker/skills/session-tracker/SKILL.md) before
batch planning, including for independently tracked research or discovery
patches. A read-only checkout does not by itself prohibit session-local tracker
writes; respect any prohibition on those writes. Reuse an existing local tracker
for this session after context loss. Do not activate tracking just because a
skill was advertised or loaded, for one-off delegation, or for children. The
tracker is session-local, independent of the conversation branch; use one
tracker for the session.

## Step 2 — Decompose

At batch entry, explicitly capture the agreed end condition, the work permitted
(including independent review, fixes, re-review and verification where authorized),
and write boundaries, including index, commit and review-preparation limits.
Readiness is not authorization: do not dispatch beyond the agreed scope or infer
permission from a limitation such as “leave the index alone.” Ask when a required
permission or material scope decision is missing.

Break the work into units that are:

- **Independent** where possible, with explicit dependencies where not
- **Self-contained** — each has a clear goal and acceptance criteria
- **Bounded** — a named set of files or areas to touch

Use the agreed reviewable slices and boundaries; agents are not commits. If the breakdown materially changes those boundaries, propose it for **human approval** before dispatching.

Build a dispatch plan. Apply the [`select-model` skill](../../packages/select-model/skills/select-model/SKILL.md) to each assignment without rereading it while its instructions are in context:

```
Unit 001: [description]  → agent A (parallel: yes)
Unit 002: [description]  → agent B (parallel: yes)
Unit 003: [description]  → agent C (depends: 001+002)
Final review             → agent D (sequential after all)
```

## Step 3 — Write sub-agent prompts

Each sub-agent prompt must be **self-contained**: the sub-agent has no memory of this conversation. Include:

1. The goal and acceptance criteria
2. File paths to read for context
3. Known affected areas and genuine off-limits boundaries
4. Coding standards or patterns to follow
5. What to report back: summary, files changed, and check results
6. Whether it should write code or only research
7. The agreed scope, approach, slice boundaries, verification, and commit policy; research details and adapt within those bounds, asking before materially changing them

**Do not** tell a sub-agent to "use your best judgment" without grounding it in concrete criteria.

## Step 4 — Dispatch

For an active tracker, before dispatch mark each affected authorized patch
underway: `implementing` for investigation or implementation, `reviewing` for
review, or another appropriate status. Reconcile patch and thread next actions;
record agreed boundaries and links to existing context. Tracking does not grant
permission.

Send independent sub-agents in a **single message** with `run_in_background: true` so they run concurrently. Dependent sub-agents must wait for their dependencies to complete.

```
Agent(
  subagent_type: "general-purpose",
  model: "<model selected by select-model>",
  description: "Implement unit 001: <short label>",
  run_in_background: true,
  isolation: "worktree",   // use when sub-agents modify files in parallel
  prompt: "..."
)
```

Use `isolation: "worktree"` when multiple sub-agents will modify source files concurrently and would otherwise conflict. Run relevant checks for each slice before moving to the next; resolve or report failures before proceeding. Independent slices may proceed in parallel.

## Step 5 — Collect and synthesize

An authorized batch proceeds through implementation, independent review, fixes
and verification, repeating review and remediation as needed within the agreed
scope. Intermediate agent results are checkpoints, not human approval gates.
Record scoped blockers and review state as they arise; continue other permitted,
runnable work rather than stopping the batch for a blocked item. Do not turn a
planned review into a claim that a person acted: record actual human review,
approval or other action separately, with its evidence. When tracking is active,
at each result or review checkpoint record the outcome, update the affected patch
and reconcile its thread's next action; link worthwhile findings and decisions from existing
documents when possible.

When the batch reaches its end condition or cannot continue:

1. Read each sub-agent's result summary
2. Verify key claims by inspecting the actual changes; do not trust summaries blindly
3. Resolve conflicts or gaps between outputs
4. Run the project's final standard checks yourself, or via a dedicated verification sub-agent
5. Produce a synthesis report covering:
   - What was completed versus what remains
   - Deviations from the plan and why
   - Passing and failing checks
   - Recommended next action

## Step 6 — Hand off

Before a human handoff or finish, reconcile the active patch and thread next
actions, blockers and actual review state in the tracker when active. When
tracking is active, at an objective switch or return record focus and return
points and reconcile next actions on both affected threads and patches.

Present the synthesis report to the user. Identify the reason for stopping:

- **Bounded scope completed:** say what is complete and any remaining out-of-scope work; do not invent a human action.
- **Human decision or confirmed review needed:** identify the actual decision or review, and distinguish review preparation blocked from a review that is open.
- **Run, budget or external constraint:** name the constraint, remaining permitted work and exact resume action. Do not say “waiting on you” unless a human action is actually required.

For every actionable human handoff item, request one concrete action, specifying
the exact path and range or review window, or explicit choices with consequences,
and what the action unlocks. If preparation is blocked, state what must change
before a review can be opened; do not imply the review is already open.

Follow the agreed commit timing for verified slices; plan approval alone is not commit authorization. Preserve existing slice commits rather than squashing them into a final commit.

## If working on a TASK

When work is driven by `docs/tasks/<NNN-name>/TASK.md`, layer these rules on top of the generic workflow:

- Read the TASK, its milestone when present, and every listed `subtasks/*/SUBTASK.md` during **Step 1**
- Mark the task in progress using the repository's documented task command before dispatching
- A task with a human-set estimate of 8 or greater must have approved subtasks before full planning or execution
- Use existing subtasks as the decomposition instead of inventing another one
- Never create subtasks or set or change an estimate without explicit human approval; `null` means unestimated
- Tell sub-agents whether to check off items in their SUBTASK file
- After human approval of the entire task for closure, invoke the [`close-task` skill](../close-task/SKILL.md), not for intermediate commits
- Follow the [`task` skill](../task/SKILL.md) for lifecycle rules and repository-specific commands

## Orchestrator rules

- **Never implement directly.** If you are about to edit a source file, stop and delegate instead.
- **Trust but verify.** Sub-agent summaries describe intent, not outcome. Inspect actual changes.
- **Fail loudly.** Report failed or incoherent output instead of papering over it.
- **Preserve parallelism.** Dispatch independent work concurrently.
- **Respect task governance.** Estimates are human-owned, and large task decomposition requires approval.
