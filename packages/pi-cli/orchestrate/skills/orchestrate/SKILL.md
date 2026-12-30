---
name: orchestrate
description: >
  Coordinate delegated work across independent assignments, including
  research. Use when delegation is chosen, not just because a task is large.
  Load session-tracker before planning tracked work. Reuse while in context.
---

# Orchestrate

Choose coordination when parallelism, cross-cutting work or context limits
justify it. Decomposition alone doesn't require workers. A one-off helper or
reviewer doesn't require this workflow.

Use Pi-advertised absolute paths for personal companions, not same-named
checkout copies. Resolve bundled references relative to the loaded skill.
After checking the project workflow, confirm Squire, the worker and
`select-model` are available before committing to this route. If optional
delegation is unavailable, work directly or sequentially instead. If required,
explain the missing capability and stop the dependent step. Once coordinating,
plan, dispatch, collect and synthesize; don't implement directly or duplicate
live assignments.

## Step 1 — Orient

Read the active worktree's applicable `AGENTS.md` and `docs/TASKS.md` when
present before selecting project tools. Follow linked guidance and inspect
the request and affected areas. For task work, use the project workflow and
the advertised `task` skill's bundled defaults only for compatible gaps.
Read the task, milestone and listed subtasks. Honor decomposition rules
before planning and reuse approved subtasks as the breakdown.

Reuse agreed scope, checks, decisions and commit timing. Use `plan-task` for
unsettled choices when useful. A bounded research assignment follows the same
model and dispatch rules; don't change implementation status just to investigate.

For tracked coordination, load the Pi-advertised `session-tracker` before
planning, including discovery. Reuse active tracking after context loss.
Only the primary maintains it; don't initialize for children or one-off help.
A read-only checkout alone doesn't prohibit session-local tracking. Respect
explicit restrictions. If tracking is required but unavailable, report the
blocker; don't silently abandon an active tracker.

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

When tracking is active, record all approved work and dependency edges
before dispatch. Include the task and subtask closeout items described in
`session-tracker` and name one owner for shared record updates in their
`next` actions. Verify the snapshot and actionable view. Follow
`session-tracker` for reconciliation, worker identity and write failures.

When available, consult the read-only `tracker_workspace` before dispatch; discover its schema. Treat the overview as a coordination aid, not verification or permission. Independently verify checkouts and worker identities.

Build a dispatch plan. Apply the `select-model` skill to each assignment without rereading it while its instructions are in context:

```
Unit 001: [description]  → agent A (parallel: yes)
Unit 002: [description]  → agent B (parallel: yes)
Unit 003: [description]  → agent C (depends: 001+002)
Final review             → agent D (sequential after all)
```

## Step 3 — Write sub-agent prompts

The project owns engineering outcomes and standards; worker assignments
divide the labor. Check planned interfaces against project guidance before
prescribing a design. Separate requirements, constraints and settled decisions
from suggestions. Don't turn a possible implementation into a mandate.

Give every worker the applicable **checkout** workflow paths and handoff
point, not a competing personal checklist. With an active tracker, reconcile
current guidance (including reviewed entries) and pass only relevant, safe,
in-scope decisions. For blind reviews, supply standards and author context at
the stage the project specifies, not as an up-front solution summary.
Require the project's self-review, checks and limits. Ask for concrete optional
follow-ups at batch end, not speculative fixes. Escalate actual blockers promptly.

Use `worker` for research, implementation and review. Workers exclude MCP tools; handle MCP requests in the parent and pass along the relevant findings. Each new session needs a **self-contained** task. Tell workers to report back rather than manage the tracker, dispatch further work or open a human review. Include:

1. The goal and acceptance criteria
2. File paths to read for context
3. Known affected areas and genuine off-limits boundaries
4. Applicable checkout instructions, task conventions, branch and index limits,
   validation, formatting, publication limits and ownership of task records
5. What to report back: summary, files changed, checks run or skipped and why,
   and any lasting decision with its non-obvious rationale for project review
6. Whether it should write code or only research
7. The agreed scope, approach, slice boundaries, verification, and commit policy; research details and adapt within those bounds, asking before materially changing them

**Do not** tell a sub-agent to "use your best judgment" without grounding it in concrete criteria.

## Step 4 — Dispatch

For an active tracker, before dispatch mark each affected work item
`active` for investigation, implementation, or review. Reconcile work item and thread
next actions; record agreed boundaries and links to existing context. Tracking does not grant
permission.

### Choose the working directory

Use the verified absolute checkout path for each assignment. Read-only workers
may share a checkout. Give concurrent writers separate worktrees or serialize
them. Reuse the assigned worktree when present. For an authorized new slice, use
the project's branch and worktree procedure. If none is specified, Worktrunk is
an option from the source checkout:

```bash
wt switch --create --base "<agreed-base>" --no-cd "<slice-branch>"
wt list --format=json
```

Verify each checkout's path, branch, base and working state (with Worktrunk,
match the branch in `items` and check `worktree.path`). Resolve ambiguity or
unrelated edits before writes. Never fall back to the parent's checkout on
failure. Pass `cwd` only, not Squire's managed `worktree` option. Agree on
integration ownership, destination and method before splitting work. Record
each temporary worktree you create for workers, its absolute path, slice
branch and intended parent branch. Keep these distinct from reused checkouts.
When tracking, create the cleanup work item described in `session-tracker`
for each new temporary worktree before dispatch.

For task implementation, assign one owner for shared task records. Have
that worker apply any required start transition once on the permitted
branch and validate metadata changes. Neither startup nor worktree
creation authorizes commits, integration or cleanup.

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

Check the actual model, directory and notices. After launch, for a known temporary worker checkout only, record its parent integration destination branch (not its worker branch) using `tracker_workspace_set` if available and authorized; discover its schema first. Do not infer permission from workspace membership. When tracking, verify and record
the implementer's or discovery worker's full delegation and session IDs as
`session-tracker` directs; keep reviewers separate. An accepted launch isn't a
result. Squire delivers results automatically; don't poll while waiting. For a
launch error or stalled worker, inspect `delegation_status` and verify whether
work started before retrying. A missing window isn't proof of failure or
success. Report unresolved launches and don't duplicate writes.

For a follow-up, verify the original worker and checkout with `delegation_status({ id })`:

- **Live:** use `session_mail_ask` with the worker's full `sessionId` as `to` when an answer is needed. A background acknowledgment isn't the answer. Use `session_mail_send` for a one-way note.
- **Exited and resumable:** use `delegation_resume` with the delegation ID, task and explicitly selected model. Keep the new delegation ID. A `delegation_fork` copies context into another session, not an independent reviewer or an isolated checkout. When tracking a resumed implementer, verify the new delegation and full session identity and update its work item association; preserve prior identities in history or linked context. A fork must not overwrite the implementer association without an explicit ownership change; record its identity separately. Recover a missing or uncertain association with `delegation_status` before retrying; do not duplicate a potentially running assignment.

Apply model selection and approval to each new assignment, including retries,
resumes and forks. Keep the implementing delegation ID with the slice through
revisions, distinct from any reviewer IDs. Follow the project review process.
For a selected Lumiere review, load `request-user-review` and keep the
implementer available through review and revision. After verifying results,
close finished disposable workers only when safe; coordinate before closing a
session someone may be using. Closing a worker does not authorize removing its
worktree, committing, merging or other worktree changes. For a Lumiere review
consultation (see `references/discussion.md` relative to the loaded
`request-user-review` skill) from a verified worker, answer via
`session_mail_reply` only. The attached worker posts the thread reply.

## Step 5 — Collect and synthesize

Map the project's applicable assessments to independent reviewers on the
same verified diff. For substantial changes (new modules, cross-layer work
or multiple implementers), separate maintainability from correctness when
delegation is authorized. Smaller reviews can combine passes. A blocker-only
assignment doesn't cover readability. Verify actual coverage and disclose
gaps, including when independent reviewers aren't available.

Group recurring findings across assignments. Route approved corrections
to affected workers within scope and verify equivalent cases, respecting
narrower approvals. Escalate material design changes and any findings the
project reserves for humans. Consolidate worthwhile follow-ups once at
handoff. Apply the project's remediation limit and re-review affected changes;
report unresolved issues rather than extending the loop.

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

At result and review checkpoints, consult the read-only workspace overview when available; verify its claims independently.

When the work reaches its end condition or cannot continue:

1. Read each sub-agent's result summary
2. Verify each actual diff in its checkout against the project policy. Reuse
   passing results for unchanged inputs; report failures and omitted checks.
3. Resolve conflicts or gaps between outputs
4. After authorized integration, verify the combined tree yourself or via a dedicated verification worker. Name the checkout, revision and checks. If integration is pending, report slice checks separately.
5. Run the cleanup below for each merged slice. Revisit pending slices when integration or worker follow-up finishes.
6. Produce a synthesis report covering:
   - What was completed versus what remains
   - Deviations from the plan and why
   - Passing and failing checks
   - Worktrees removed or retained, with paths and reasons for retention
   - Recommended next action

### Clean up merged worker worktrees

Remove temporary worker worktrees you created as soon as all of the following
hold, subject to project and user restrictions:

- All workers using the checkout have exited and no review, revision or
  verification still needs it.
- `git worktree list --porcelain` confirms the recorded path and branch.
  The checkout is unlocked and clean, including no untracked work. Preserve
  any local files of value, including ignored files.
- The current slice tip is merged into the recorded parent branch. Check
  `git merge-base --is-ancestor <slice-tip> <parent-branch>`. For a squash or
  rebase, require equivalent integration evidence covering that exact tip.

From the parent checkout, follow the project's removal procedure or use
`git worktree remove -- "<worker-path>"`. Verify the path is absent from
`git worktree list --porcelain`. Never force removal, delete branches, or
remove the parent or a reused checkout. If ownership, permission or merge
evidence is unclear, or removal fails, leave the checkout in place and report why.

When tracking, reconcile each cleanup item after integration, worker
follow-up and before handoff. Verify removal before marking it done.

## Step 6 — Hand off

Before a human handoff or finish, reconcile the active work item and thread next
actions, blockers and actual review state in the tracker when active. When
tracking is active, at an objective switch or return record focus and return
points and reconcile next actions on both affected threads and work items.

Consolidate worker decisions and rationale for the project's designated
review checkpoint. Apply it once at the prescribed stage, not per worker
or again at commit. Don't write decision records without authorization.

Present the synthesis report to the user. Identify the reason for stopping:

- **Bounded scope completed:** say what is complete and any remaining out-of-scope work; do not invent a human action.
- **Human decision or confirmed review needed:** identify the actual decision or review, and distinguish review preparation blocked from a review that is open.
- **Run, budget or external constraint:** name the constraint, remaining permitted work and exact resume action. Do not say “waiting on you” unless a human action is actually required.

For every actionable human handoff item, request one concrete action, specifying
the exact path and range or review window, or explicit choices with consequences,
and what the action unlocks. If preparation is blocked, state what must change
before a review can be opened; do not imply the review is already open.

Follow agreed commit timing and project history conventions. Plan approval
alone doesn't authorize commits. Don't rewrite slice commits without permission.

Follow the project's task lifecycle. Use the `task` skill's closure and
publication guidance for task work. Do not infer whole-task approval, PR
publication or merge authority from a scoped commit.

## Orchestrator rules

- **Never implement directly.** If you are about to edit a source file, stop and delegate instead.
- **Trust but verify.** Sub-agent summaries describe intent, not outcome. Inspect actual changes.
- **Fail loudly.** Report failed or incoherent output instead of papering over it.
- **Preserve parallelism.** Dispatch independent work concurrently.
- **Respect task governance.** Respect human-owned estimates and project decomposition rules.
