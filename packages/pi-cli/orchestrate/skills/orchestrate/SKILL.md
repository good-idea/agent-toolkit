---
name: orchestrate
description: >
  Orchestrate focused work items, including research or discovery work items; load the
  Pi-advertised session-tracker skill before planning or dispatching tracked
  work items, not a cwd copy. Use for large or parallel work, not a one-off helper
  or reviewer. Don't reload while these instructions remain in context.
---

# Orchestrate

**Companion skills:** Load each named skill from its Pi-advertised absolute `SKILL.md` location, not from this project or a sibling package. If a required companion is not advertised, ask the user to install or enable it and reload Pi; stop the dependent step rather than guessing a path. Resolve bundled references relative to the loaded skill directory.

Use this skill when a piece of work is too large or too parallel to execute in a single agent. Read it when choosing to orchestrate, then reuse it while its instructions remain in context; don't reread it for each dispatch. The orchestrating agent **plans, dispatches, collects, and synthesizes** — it does not write source code or edit files itself.

## When to use

Consider orchestration when one or more of these make coordination worthwhile:

- The work splits into 3+ pieces that can progress independently
- It spans multiple subsystems, packages, or layers
- A single agent's context would be swamped by the required reading

Otherwise, do the work directly. A task estimated 8 or higher still requires approved subtask decomposition, not necessarily orchestration. A one-off research, review, or verification agent is not by itself a reason to orchestrate.

## Related skills

- `task` skill — task rules when the work is driven by a TASK file
- `execute-task` skill — direct execution for simpler work
- `plan-task` skill — agree on scope and commit timing before routing
- `select-model` skill — reuse its instructions if already in context

## Step 1 — Orient

Read everything needed to plan before dispatching anything:

- The request, specification, or TASK being implemented
- Repository conventions such as `AGENTS.md`, `CONTRIBUTING.md`, and relevant local READMEs
- The actual code in the areas to be touched — enough to scope the work, not to implement it

Use `plan-task` to agree on direction before deciding to orchestrate. Reuse an already agreed plan and commit timing; do not repeat the planning interview unless a new material issue needs a decision. If context is thin, use the same model selection, tracker and dispatch steps below for a read-only research assignment before planning implementation.

If you are the primary orchestrator coordinating individually tracked work items,
load the session-tracker skill before
planning, including for independently tracked research or discovery
work items. A read-only checkout does not by itself prohibit session-local tracker
writes; respect any prohibition on those writes. Reuse an existing local tracker
for this session after context loss. Do not activate tracking just because a
skill was advertised or loaded, for one-off delegation, or for children. The
tracker is session-local, independent of the conversation branch; use one
tracker for the session.

## Step 2 — Decompose

At the start, explicitly capture the agreed end condition, the work permitted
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

Once the tracked plan is approved, immediately record all approved threads, work items and dependency edges in the tracker, before any dispatch; verify the full snapshot and actionable view against the plan. Reconcile existing records rather than duplicating them on resume, result or handoff. Follow the session-tracker skill for IDs, ordering and write failures. This is not permission to expand scope.

Build a dispatch plan. Apply the `select-model` skill to each assignment without rereading it while its instructions are in context:

```
Unit 001: [description]  → agent A (parallel: yes)
Unit 002: [description]  → agent B (parallel: yes)
Unit 003: [description]  → agent C (depends: 001+002)
Final review             → agent D (sequential after all)
```

## Step 3 — Write sub-agent prompts

Use `worker` for research, implementation and review. Workers exclude MCP tools; handle MCP requests in the parent and pass along the relevant findings. Each new session needs a **self-contained** task. Tell workers to report back rather than manage the tracker, dispatch further work or open a human review. Include:

1. The goal and acceptance criteria
2. File paths to read for context
3. Known affected areas and genuine off-limits boundaries
4. Coding standards or patterns to follow
5. What to report back: summary, files changed, and check results
6. Whether it should write code or only research
7. The agreed scope, approach, slice boundaries, verification, and commit policy; research details and adapt within those bounds, asking before materially changing them

**Do not** tell a sub-agent to "use your best judgment" without grounding it in concrete criteria.

## Step 4 — Dispatch

For an active tracker, before dispatch mark each affected work item
`active` for investigation, implementation, or review. Reconcile work item and thread
next actions; record agreed boundaries and links to existing context. Tracking does not grant
permission.

### Choose the working directory

Use the verified absolute checkout path for each assignment. Read-only workers may share a checkout. Give concurrent writers separate worktrees or serialize them. Reuse the assigned worktree when present. For an authorized new slice, use Worktrunk from the source checkout:

```bash
wt switch --create --base "<agreed-base>" --no-cd "<slice-branch>"
wt list --format=json
```

Match the branch in `items`, verify its `worktree.path`, checked-out branch, base and working state before dispatch. Don't assume a directory layout or fall back to the parent's checkout on failure. Resolve ambiguous targets or unrelated edits before writing. Pass `cwd` only, not Squire's managed `worktree` option. Identify who will integrate the slices, the destination and the permitted integration method before splitting work. Worktree creation does not authorize commits, merges or cleanup.

### Launch and follow up

Use [Squire](https://github.com/gvanderclay/pi-squire). Send independent `delegate` calls together; they run in the background. Wait for verified prerequisites before dependent assignments.

```js
delegate({
  agent: 'worker',
  model: '<exact ID from select-model>',
  label: '01-decoder',
  cwd: '<verified absolute path>',
  task: '<self-contained assignment>',
})
```

Check the actual model, directory and notices. For each verified implementation or discovery launch, record its `worker: {delegationId, sessionId}` (full Pi session ID) on the tracked work item; keep reviewer identities separately rather than overwriting the implementer; verify the association in the snapshot. Discover the native tracker schema before mutation and ask the user to load a compatible version if stale, then rediscover it, as the tracker skill directs. An accepted launch isn't a result. Squire delivers results automatically; don't poll while waiting. For a launch error or stalled worker, inspect `delegation_status` and verify whether work started before retrying. A missing window isn't proof of failure or success. Report unresolved launches and don't duplicate writes.

For a follow-up, verify the original worker and checkout with `delegation_status({ id })`:

- **Live:** use `session_mail_ask` with the worker's full `sessionId` as `to` when an answer is needed. A background acknowledgment isn't the answer. Use `session_mail_send` for a one-way note.
- **Exited and resumable:** use `delegation_resume` with the delegation ID, task and explicitly selected model. Keep the new delegation ID. A `delegation_fork` copies context into another session, not an independent reviewer or an isolated checkout. On resume of the assigned implementer, verify the new delegation and full session identity and update its work item association; preserve prior identities in history or linked context. A fork must not overwrite the implementer association without an explicit ownership change; record its identity separately. Recover a missing or uncertain association with `delegation_status` before retrying; do not duplicate a potentially running assignment.

Apply model selection and approval to each new assignment, including retries, resumes and forks. Keep the implementing delegation ID with the slice through revisions, distinct from any reviewer IDs. For human review, load `request-user-review`; keep the implementer available through review and revision. After verifying results, close finished disposable workers only when safe; coordinate before closing a session someone may be using. Closing a worker does not authorize removing its worktree, committing, merging or other worktree changes. For a review consultation (see `references/discussion.md` relative to the loaded `request-user-review` skill) from a verified worker, answer via `session_mail_reply` only. The attached worker posts the thread reply.

## Step 5 — Collect and synthesize

Permitted work proceeds through implementation, independent review, fixes
and verification, repeating review and remediation as needed within the agreed
scope. Intermediate agent results are checkpoints, not human approval gates.
Record scoped blockers and review state as they arise; continue other permitted,
runnable work rather than stopping all work for a blocked item. Do not turn a
planned review into a claim that a person acted: record actual human review,
approval or other action separately, with its evidence. When tracking is active,
at each result or review checkpoint record the outcome, update the affected work item
and reconcile its thread's next action; link worthwhile findings and decisions from existing
documents when possible.

When the work reaches its end condition or cannot continue:

1. Read each sub-agent's result summary
2. Verify each slice in its own checkout; do not trust summaries blindly.
3. Resolve conflicts or gaps between outputs
4. After authorized integration, verify the combined tree yourself or via a dedicated verification worker. Name the checkout, revision and checks. If integration is pending, report slice checks separately.
5. Produce a synthesis report covering:
   - What was completed versus what remains
   - Deviations from the plan and why
   - Passing and failing checks
   - Recommended next action

## Step 6 — Hand off

Before a human handoff or finish, reconcile the active work item and thread next
actions, blockers and actual review state in the tracker when active. When
tracking is active, at an objective switch or return record focus and return
points and reconcile next actions on both affected threads and work items.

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
- Mark the task in progress before dispatching using the `task` skill’s portable command setup and dprint prerequisites from the consuming project root
- A task with a human-set estimate of 8 or greater must have approved subtasks before full planning or execution
- Use existing subtasks as the decomposition instead of inventing another one
- Never create subtasks or set or change an estimate without explicit human approval; `null` means unestimated
- Tell sub-agents whether to check off items in their SUBTASK file
- After human approval of the entire task for closure, follow the completion guidance in the `task` skill, not for intermediate commits
- Follow the `task` skill for lifecycle rules and repository-specific commands

## Orchestrator rules

- **Never implement directly.** If you are about to edit a source file, stop and delegate instead.
- **Trust but verify.** Sub-agent summaries describe intent, not outcome. Inspect actual changes.
- **Fail loudly.** Report failed or incoherent output instead of papering over it.
- **Preserve parallelism.** Dispatch independent work concurrently.
- **Respect task governance.** Estimates are human-owned, and large task decomposition requires approval.
