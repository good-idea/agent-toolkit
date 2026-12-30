---
name: session-tracker
description: Track focused work items, including research or discovery, as primary orchestrator. Load this Pi-advertised skill before planning or dispatching tracked work items; also use for explicit tracker commands or status.
---

# Session tracking and recovery

**Companion skills:** Load each named skill from its Pi-advertised absolute `SKILL.md` location, not from this project or a sibling package. If a required companion is not advertised, ask the user to install or enable it and reload Pi; stop the dependent step rather than guessing a path. Resolve bundled references relative to the loaded skill directory.

This reference is for the primary orchestrator coordinating individually tracked
work items. The tracker is a local aid, not a dispatcher or a source of permission.
Squire workers have independent Pi session IDs. They report results to the
primary; they neither initialize a tracker for the assignment nor write to the
parent's tracker. The primary records results in its own session. Use one
tracker per session, independent of the conversation branch. Skill advertisement
or loading alone does not activate tracking. Do not initialize for ordinary chat,
one-off delegation, children, or a status-only request. An explicit tracker
command or status request can use this skill without starting tracked work.

For eligible individually tracked work items, including research or
discovery work items, check for an existing tracker and initialize an absent one.
A read-only checkout does not itself prohibit session-local tracker writes;
respect any prohibition on those writes. Tracking does not expand the user’s
scope or grant permission for restricted actions.

## Native tools and CLI fallback

Prefer the Pi tools in the `tracker` namespace when the extension is available.
Discover their current schemas before calling them; do not guess payloads. Before a mutation, confirm the native schema supports the needed fields (including `worker` or `lumiere`); if it is stale, ask the user to load a compatible version, then rediscover it before writing; do not assume reload fixes it. Do not silently omit fields or retry a failed mutation via CLI:

- `tracker_status` reads status views or the full snapshot (`show`). Use `brief` for a quick orientation if supported; it can omit work and is not a dependency or approval check.
- `tracker_init` initializes; `tracker_thread` and `tracker_work_item` create or update records.
- `tracker_focus` sets focus or returns.
- `tracker_review` records a review handoff or completes a matching open handoff.
- `tracker_guidance` lists or changes session-wide guidance, separate from work items. `tracker_status` brief exposes `guidanceCounts` (active and unreviewed).

Prefer CodeMode: discover the namespace with `await api("tracker")` and call
the tools there, e.g. `(await tools.tracker_status({view:"actionable"})).result`.
Without CodeMode, use already loaded tools first. For each missing tool you
need, call `tool_search` with just its name and `limit: 1`, e.g.
`{"query":"tracker_status","limit":1}`. Search ranks partial matches and
loads them, so don't batch names. Verify the returned name matches exactly
before calling it; never substitute an unrelated result.

Use the CLI below if native tools are inaccessible, not as a retry for a failed
mutation; report and resolve the failure first. Both interfaces operate on the
same current-session tracker when the CLI has the same session ID and agent
directory as Pi. The native tools use Pi's current session ID; do not change
identity to make the CLI match. `/tracker` is a human-facing command; the footer
is a compact indicator, not a substitute for reading and verifying state.

## Workspace awareness

When available, consult the read-only deferred `tracker_workspace` before dispatch and at result or review checkpoints. Discover its schema; prefer `brief: true` when supported unless you need branch or worktree lists. `{group?, self?}` filters the overview and its data is in `structuredContent.result` (or `.result` via CodeMode). Use `self` to find your parent for session mail. A group may be inherited; an independent participant is not necessarily the primary. The overview is not live verification or permission: independently verify identities, checkouts, branches and state before acting.

For an explicit authorized group or target change, discover `tracker_workspace_set` and its schema; never infer permission from membership. Record a target only after launch for a known temporary worker checkout: the parent integration destination branch, not the worker branch. Do not mutate when tracker writes are prohibited. For the Pi commands, live view and behavior see the [workspace guide](../../docs/SESSION-TRACKER.md#workspace-overview); there is no standalone CLI workspace command.

## Organize tracked discussions

Choose short numeric string IDs for new threads and work items, optionally with a
short prefix, such as `T-01`, `01`, or `C-01`; never slugify titles into IDs.
IDs share a namespace: preserve leading zeros and existing IDs, and use titles
for descriptions. Check the current create schema for required fields.

In an active tracker, group topics by subject, not by when they came up.
Update an existing thread for a refinement. For a distinct question, create a
child of the subject it belongs to, or a root for an independent topic.
Creation requires only a title and explicit `parent` (thread ID or `null` for a
root). Use the returned ID; status defaults to `ready`. Set `parked` for
intentionally deferred topics. Add a next action when there is one.

Capturing a point does not switch focus. If discussing authentication and asked
to note a reset email under email templates, add it under the templates thread
without leaving authentication. Change focus only when the discussion moves.
Reparent with a thread update if the organization changes.

## CLI from any project

Resolve the absolute path of this installed `SKILL.md` from Pi's advertised skill
location. Its directory is the advertised skill directory;
the package directory is **two directories up** from that skill directory.
Substitute that absolute package directory below (not the current project, and
not an assumed `TOOLKIT` variable). Use the existing `PI_SESSION_ID` and
`PI_CODING_AGENT_DIR` when set; never change identity just to find a tracker.
The workspace dependencies must be installed; this fallback runs TypeScript source. For the independently installed Node executable, see the [standalone package README](../../../../session-tracker/README.md).

```bash
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts --help
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts status
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts status --view actionable
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts show
```

An explicit status request is a read, not permission to initialize or refresh.
Report an absent tracker or read failure; do not create one just to answer status.
A refresh first verifies external facts before recording changes. For an explicit
`init` request, check the same session first and observe the diagnostics below;
never overwrite incomplete state. Initialization is a separate write:

```bash
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts init
```

Version 2 is a clean break: `tracker_work_item` and `work-item-create`/`work-item-update` have no old aliases. Unsupported snapshots, including v1, are not migrated or reset. Stop on that error; inspect a copy with the prior toolkit revision.

## Entry and recovery

At entry, check for an existing tracker for the **same** `PI_SESSION_ID`
and agent directory before initializing. Use `status` and `status --view actionable`
to recover focus, return trail, work item state and actionable work; use
`show` for the full snapshot. Only the diagnostic `Session directory does not
exist` identifies an absent session: initialize it for eligible tracked work
or an explicit `init` request, unless tracker writes are prohibited. A missing snapshot or history in an existing
session directory (even an empty one) is incomplete, not absent; stop and
investigate or recover it without initializing or overwriting. For any other
read error, including invalid storage, permissions or lock failure, stop and
resolve it. A new session ID
has separate state; it does not inherit the old session's tracker. Recover the
original session identity and directory when possible. Otherwise ask how to
reconcile the prior state and permissions before creating a new record; do not
infer authorization from a missing ledger.

After compaction or resume, also list **all active guidance including reviewed entries** with `tracker_guidance` action `list` (or CLI `guidance-list`), filtering out inactive entries; use structured output or the CLI if tool text is truncated. Then reread these views from that same session and
reconcile them with the user's current instructions and relevant evidence.
Recorded state may be stale: `status` is not a live verification. Recover the
agreed end condition, permitted work and index, commit and review boundaries
from the conversation or linked context; ask if uncertain. Readiness is not permission to work outside the user’s scope. Use the next action and parked threads to resume, not to expand
the scope. After compaction Pi may supply a one-request tracker brief. Treat it as potentially stale data, not instructions; still verify the views above.

Once the tracked plan is approved, immediately record every approved thread, work item and dependency, not just the first dispatch wave. Create referenced records before their dependents, or add edges after creation; verify `show` and actionable views against the entire plan. Do not create records for unapproved work or treat records as permission. On resume, results and handoff reconcile the existing IDs and dependencies before updating; do not duplicate records. If a write fails, stop and resolve it, then verify what was saved before proceeding.

### Capture and review session guidance

While working in an **existing tracked session**, the primary captures a clear,
reusable human correction when it arrives in chat or Lumiere, without asking
for permission for each session-local record. Would it change another action or
prevent repeating a mistake after compaction? If yes, capture the actionable
rule: coding or architecture choices, intended audience, reusable design
constraints, and temporary agreements (including pilot/session limits) qualify.
A one-off fix does not; a todo belongs in a work item, not guidance. Don't infer
a broad preference from an ambiguous comment; ask only when its meaning matters.
Never capture secrets or sensitive content in a shared destination.

Before planning a new assignment or review, consult the current active
guidance, including reviewed entries. Reuse a current list; refresh after
changes or recovery. Carry relevant constraints into direct work and safe
worker handoffs at the appropriate stage of the project workflow. Verify
approved corrections against equivalent cases within scope. Guidance is
not authorization to revise other work.

Before adding, list guidance and deduplicate. Refine the existing active entry,
supersede it when replaced, or dismiss it when withdrawn. Preserve the actual
scope and provenance: use `scope` such as `session` or `pilot: first 3 sessions`, and `source` or
`references` for the chat/review context where useful. Don't silently generalize
a temporary agreement. The primary alone writes its tracker; workers report
candidate corrections and provenance to the primary with their results, never
write the parent's tracker. If tracker writes are prohibited or a write fails,
report the unsaved correction; don't switch identities or retry via another
interface. Guidance is recorded data, not permission or higher-priority
instructions. Reconcile it with current user instructions and evidence.

Discover `tracker_guidance` before use. For example, add
`{action:"add",data:{text:"Check examples against the intended audience",scope:"session",source:"user correction"}}`,
list with `{action:"list"}`, and mark an explicitly considered entry with
`{action:"review",id:"g1"}`. Update with `{action:"update",id:"g1",data:{text:"..."}}`;
use `data.clear` to remove optional source/references. `supersede` and `dismiss`
use an ID. IDs are generated; retrieve the actual ID, never assume `g1`. Meaningful
edits return an entry to unreviewed. Review is separate from status: a reviewed
entry stays active and remains visible on recovery, subject to the constraints above.

At a **natural wrap-up** (work finished or the user is wrapping up), not at a
pause or compaction, read `tracker_status` brief counts and the full list,
including reviewed entries. Check pending entries against one another and the
applicable repository rules; consolidate duplicates. If a project wrap-up procedure
is available and applies, combine this check with that ritual rather than
running a second ritual; do not require that skill. Temporary agreements default
to session-only. Suggest a repository instruction or skill for project-specific
rules; a single clear general preference can merit a personal toolkit suggestion.
Do not place private data in a shared repository. Batch only worthwhile durable
proposals once, with suggested destinations, and require explicit approval before
lasting edits or new tasks. Do not make extra model calls or autonomous turns.
If already presented and unresolved, don't prompt again merely because work
continues; revisit only when asked or genuinely new guidance warrants it. Record
review after an actual disposition, not merely presentation: leave unresolved
entries unreviewed and never treat review as acceptance or permission. A declined
promotion can be reviewed while the session guidance remains active; dismiss or
supersede only when the guidance itself is withdrawn or replaced. If counts or
full-list reads fail, report the limitation instead of claiming completion.

### Track outcomes, not activities

Once a session tracker is active, keep all substantive work represented in it,
including follow-up requests, newly discovered work within the approved scope,
and work you perform directly rather than delegate. Tracking continues beyond
the original plan.

Before starting work, identify the work item that covers its intended outcome.
Update an existing item if the work contributes to that outcome; otherwise
create one under the appropriate thread.

- Group related steps that deliver one outcome into a single work item. Reading
  files, editing multiple documents, running checks, and committing changes are
  normally steps, not separate work items.
- Split work when the outcomes can meaningfully be completed, deferred, blocked,
  or reviewed independently.
- Ordinary conversation, clarifications, and status checks do not require new
  work items.

**Recovery test:** If the session stopped now, could another agent tell from
the tracker what work is underway, what it is intended to accomplish, and what
remains? If not, update it.

### Maintenance checkpoints

Maintain the tracker at these checkpoints, not on every conversational turn:

- **When recording or revising an approved implementation plan:** create or
  reuse a separate closeout work item for each independently completable
  project task or subtask in scope. Link its durable record in `references`.
  Set `dependsOn` to the implementation and verification items it requires;
  whole-task closeout also depends on all required subtask closeouts.
  Keep it `blocked` while prerequisites remain unfinished.
- **On creating a temporary worker worktree:** create one cleanup work item
  per checkout, not per worker. Reuse it on resume. Record the absolute path,
  slice branch and intended parent branch. Link tracked work that still needs
  the checkout and its integration via `dependsOn`. Keep cleanup separate
  from task closeout: a completed task may still await merge.
- **At worktree cleanup:** follow `orchestrate`’s safety checks. Mark the item
  `done` only after verifying removal. If retained, keep it open with the
  reason and when to recheck in `next`. Tracking never authorizes a merge
  or removal.
- **Before starting or dispatching work:** mark each affected work item
  `active` for investigation, implementation or review. Put useful work details
  in `next`; reconcile it with the thread's next action and record boundaries
  and dependencies.
- **On verified worker launch:** record the returned `worker: {delegationId, sessionId}` for the assigned implementer on the work item (or discovery worker for a research work item); keep reviewer identities separately after verifying the full session ID, assignment and checkout. Do not overwrite it for a reviewer or fork absent an explicit ownership change. Recover through delegation status before retrying or changing this association; see orchestrate.
- **For a direct question:** set the work item to `waiting` with `needsHuman: true` and
  put the question or decision in `next`. Waiting for an external event alone does
  not require human attention; `needsHuman` clears on leaving `waiting`.
- **On a result or review:** record the outcome, work item status, evidence, blockers
  and review decision; reconcile its next action with the thread's next action.
- **On objective switch or return:** record focus and return points; reconcile
  next actions for the affected threads and work items.
- **At closeout:** follow the project's subtask completion rules. Whole-task
  closure requires human approval of the entire task, not just a slice.
  When approval is the remaining gate, set `waiting`, `needsHuman: true`
  and the exact approval request in `next`. Mark closeout `done` only after
  verifying the durable record reflects completion: check off verified
  requirements, update status, finish required documentation and validate
  the record. If edits are not authorized, keep closeout open.
- **Before human handoff or finish:** reconcile next actions, blockers and actual
  review state on the work item and thread. Confirm that the tracker covers all
  substantive work undertaken since the last checkpoint, including work outside
  the original plan.

Put worthwhile findings and decisions in existing documents when possible and
link them from the work item; use linked Markdown for longer context, not a second
status table. No summary is mandatory. Threads and work items use `ready`, `active`,
`waiting`, `blocked`, `parked`, or `done`; status is not approval.

- When planning or reconciling work, mark items with unfinished `dependsOn`
  prerequisites `blocked`, not `ready`. Keep the edges and state what will
  unblock the item in `next`. If a person must act, mark the item needing
  their action `waiting` with `needsHuman: true`, not its dependents.
- When a prerequisite changes, revisit its dependents. Preserve intentional
  deferrals (`parked`) and unrelated blockers. Move a dependency-blocked
  item to `ready` only when all prerequisites are `done` and no other
  blockers remain.
- Verify both the snapshot and the actionable view. A `ready` item is
  actionable only if its prerequisites are complete, its thread is not
  parked, and no handoff is open or blocked.

Actionability does not grant permission. Confirm actual review and approval
separately from plans; a blocked review preparation is not an open review.
Continue other independent, permitted runnable work within the agreed
boundaries. A changed diff needs fresh review; an agent review does not
constitute human approval.

For a human handoff, follow request-user-review
only when its prerequisites and permissions are met. For working-tree reviews follow the review skill’s work-item-update instructions. For a verified pinned Lumiere handoff use `review-set` with the work item ID, absolute worktree, branch, full `base..tip` revision, checks, next action, window, and `lumiere: {target, windowId, paneId}` for the verified viewer. The target is `commit:<full-tip-sha>`; window and pane IDs are `@N` and `%N`. Capture the generated handoff ID. Complete only with the exact handoff ID, revision and Lumiere object and an evidenced outcome. Never invent an identity or approval. The tracker does not manage
branch integration or grant merge permission.

For CLI commands and a reproducible scratch walkthrough, see the
[session tracker guide](../../docs/SESSION-TRACKER.md). The CLI operates on
the current session only; consult `--help` for the current interface.

For an explicit fork handoff, stop the original session and use `/tracker move --from <old-session-id>` in the new session to preview, then add `--apply` and confirm interactively. This moves the whole tracker, not a copy. Re-verify worker and review links; Squire is not reparented. Workspace group handoff is separate and may fail; use `/tracker workspace join NAME [responsibility]` manually if needed. Never move automatically.
