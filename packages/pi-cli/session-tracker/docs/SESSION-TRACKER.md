# Session Tracker

MVP workflow using the repository's local CLI. The tracker is session-local and records state, not permission or live verification.

A **thread** is a subject worth returning to. A **work item** is a focused piece of work with a completion condition, whether research, a decision, or code. Several work items can share a branch or worktree. The primary orchestrator uses tracking for individually tracked work items; explicit tracker commands and status requests are also supported. Eligible individually tracked discovery work is included; ordinary chat, one-off delegation, children and status-only requests do not automatically initialize it.

## Workspace overview

In Pi, `/tracker workspace [--by worktree] [--group NAME] [--self] [--all]` opens a repository overview that refreshes live while the TUI is open. `/tracker workspace join NAME [responsibility]` joins a group; `/tracker workspace leave` leaves it. `/tracker workspace target DELEGATION BRANCH` records the parent integration destination branch (not the worker branch) for a known temporary worker checkout after launch. These are explicit changes, not dispatch or authorization. A child can inherit a group; independent sessions can participate without being the primary orchestrator.

For agents, discover the deferred `tracker_workspace` tool and read `structuredContent.result` (or `.result` via CodeMode); its optional input is `{group?, self?, all?, brief?}`. It is read-only. Discover the separate `tracker_workspace_set` schema before an explicit join, leave or target mutation; do not guess its payload or use it if writes are prohibited. Use self lookup to identify your parent and route mail. Consult the overview before dispatch and at checkpoints when available, but verify checkout, branch, worker identity and actual state independently: it is not proof of ownership, completion or permission. Warnings and missing entries require investigation, not assumptions. Workspace is not exposed by the standalone CLI or a Roam adapter.

For routine checkpoints, `brief: true` keeps agents, routing and attention but replaces the worktree and unchecked-out branch lists with `inventory` counts. Omit it for checkout investigation.

By default, the Pi overview hides finished workers without unresolved items, a target, or visible descendants (except the current session); it reports the hidden count. Use `/tracker workspace --all` or `{all: true}` to include history. `/tracker workspace --by worktree` retains the full inventory. If tool text is truncated, filter by group or self, or inspect structured content via CodeMode.

The overview combines repository worktrees, unchecked-out local branches, sessions, tracker focus and items, and attention notices. The shared adapter modules `extensions/workspace-sources.ts` and `extensions/workspace.ts` expose discovery and workspace operations; import them with `.js` specifiers. Source discovery reports all local branches and warnings, while the workspace view reports unchecked-out branches. Joining with an empty group leaves; recording intent associates a temporary worker delegation with its parent integration destination.

## tmux window badge

Interactive Pi inside tmux publishes window-local `@pi-tracker-state` and
`@pi-tracker-until` options for the window containing its launch pane. A tmux
theme can render these in `window-status-format` and
`window-status-current-format`, independently of the window name. Only display
the badge while `@pi-tracker-until` is later than the current Unix time in
seconds; the short lease also hides badges after an unclean exit. The badge
is steady and does not change tmux's status interval. No tracker content or
pane identifiers are persisted for this display.

The badge and Pi footer read the same tracker snapshot. Blue requires both an
active tracked item and a live Pi turn, even when a review is open. A turn by
itself does not turn blocked or waiting work blue. Otherwise, waiting work
(including working-tree reviews without a pinned handoff) or an open pinned
review is yellow, blocked work is red, and actionable ready work is green,
in that order. The badge does not detect independently running workers. No eligible
work means no badge. The first Pi pane to publish
holds the window's badge until it clears it or its lease expires; focusing a
different pane doesn't transfer ownership.

## Native compaction and brief status

Pi handles summarization and its recent-message tail. Before compaction, the adapter reads an **existing** tracker without waiting for a busy lock. Only after success does it persist a checkpoint in the Pi log. It never initializes a tracker, infers progress, changes a status, starts a turn or makes a model request. Missing or unreadable state leaves native compaction alone.

On the first context request after success (including an overflow retry or a restart before the next prompt), the adapter rereads the same session's tracker and adds a brief to the request's copy of the compaction summary. It does not rewrite the saved summary or append tracker prose to the transcript. A fork with a new session ID cannot consume the parent's checkpoint. The tracker itself remains session-wide, not branch-local.

Use `tracker_status({view: "brief"})` in Pi for the same index on demand. The summary is at most 2,400 characters, not a token guarantee. It gives focus, next action, a note and first reference when available, recent return points, counts and prioritized open work. Human decisions come first. Rows and fields can be omitted or shortened. Verify full status, actionable work, current instructions and evidence before acting. A brief is not a permission grant or a replacement for recording decisions.

## Versioning and log analysis

`0.2.0` is the first stamped **Pi tracker behavior version**. It comes from [the adapter manifest](../package.json) at load time. Bump the minor version for new behavior or workflow changes and the patch for fixes affecting observations, including changes in the shared application that affect Pi. Reload Pi after changes. Documentation-only edits need no bump. This is distinct from the standalone package version, snapshot schema v2 and a particular tracker's monotonically increasing revision.

Read `trackerVersion` from the brief result or the following Pi JSONL custom entries' `data`:

- `session-tracker-activity`: loaded version at run start and settlement, even without an initialized tracker. This proves the adapter was loaded, not that tracking was used.
- `session-tracker-checkpoint`: session and compaction IDs, reason, retry flag, pre-compaction revision, last update time and number of branch messages since that update (including tool traffic). This measures a gap, not proof of staleness.
- `session-tracker-recovery`: session and compaction IDs, version, revision actually read and note size in characters. This records context preparation, not provider acceptance or a successful response.

Group by session ID and compaction ID on the relevant branch. Split sessions at version changes, including reloads between checkpoint and recovery. Treat unstamped records as unknown; never infer a historical version from today's checkout. Compare with the tracker event log as of the revision, not just the final snapshot. Keep raw logs private and report aggregate or anonymized results.

### Questions for the next log review

- By version and compaction reason, how often did a tracked compaction lead to one recovery, none or duplicates? Separate sessions ending before a request, aborted attempts, forks and unreadable trackers.
- Did the next actions respect focus, pauses, approval gates and worker assignments? Did the agent verify status, duplicate work or ask again about a settled decision? Inspect examples where the brief omitted relevant work.
- Does a large message gap or revision change predict a stale next action? Would an earlier reminder have helped, or just added noise?
- For comparable models, windows and workloads, what fraction of the window did the first successful request use? How did input, cache reads and time to the next compaction change over repeated cycles? Separate native from extension summaries.
- How often were brief status and workspace views used? Compare returned sizes, follow-up full reads and missed warnings. Are inventories or worker details the larger remaining cost?

## Session guidance

Session guidance is a separate session-wide collection, not work items or
permission. Capture short actionable corrections with their actual scope and
optional source/references; do not capture one-off fixes or todos as rules.
The primary owns the active tracker. Workers report candidate corrections to
it, never write the parent's tracker. The [session-tracker skill](../skills/session-tracker/SKILL.md#capture-and-review-session-guidance)
describes capture, deduplication, recovery, and an approval-gated wrap-up.

In Pi, `/tracker guidance` shows active entries and counts;
`/tracker guidance add Verify the intended audience` adds session-scoped
unreviewed guidance. `/tracker guidance review` displays pending entries for
discussion without changing them. After disposition, `/tracker guidance review
g1` marks that ID reviewed while it remains active. Use the actual generated ID.
The compact `/tracker` overlay shows up to three recent active entries. The
full guidance view displays up to 50 and points to the full tool or CLI list.

Discover `tracker_guidance` for list, add, update, supersede, dismiss and review.
List returns active and inactive history: filter for active, **including reviewed**,
on resume or compaction. Use structured output or CLI when tool text truncates.
`tracker_status` brief includes `guidanceCounts` with exact `active` and
`unreviewed` counts. The bounded brief reserves space for recent active guidance,
but can omit or clip entries: follow its full-list pointer. It is potentially
stale data, not instructions or authorization. A meaningful edit resets review;
review alone does not deactivate or approve a rule. Terminal controls in the
slash display are escaped.

From the installed skill's resolved package directory, CLI examples are:

```sh
tracker() { pnpm --dir "<absolute-package-dir>" exec tsx cli.ts "$@"; }
tracker guidance-add '{"text":"Verify the intended audience","scope":"session","source":"user correction"}'
tracker guidance-list
tracker guidance-update g1 '{"text":"Verify examples against the intended audience"}'
tracker guidance-review g1
tracker guidance-supersede g1  # or guidance-dismiss g1 when withdrawn
```

These commands use the current session and agent directory. Replace `g1` with
the returned ID. Optional `source` and `references` can be removed by update
with `clear`, for example `'{"clear":["source"]}'`; this works through both
CLI and Pi. No command promotes guidance into durable files or tasks. Such
changes need separate explicit approval. `guidance-list` prints all states;
mutations append history and preserve the rest of the tracker.

## Thread placement

Create a thread with a title and an explicit conceptual parent. Use `{"title":"Email templates","parent":null}` for a root. Use its returned ID as the parent for a subtopic, e.g. `{"title":"Reset emails","parent":"t1"}`. IDs are generated when omitted; status defaults to `ready`. Capture or update a topic without switching focus. To move a thread to the top level, update its parent to `null`.

Version 2 snapshots use `workItems`; version 1 and other unsupported versions are rejected without migration or reset. Inspect a copy using the prior toolkit revision. There are no old tool or command aliases. Roots are stored without a parent field, and historical `raisedDuring` metadata is read-only and does not affect nesting.

## CLI and recovery

Load the [session-tracker skill](../skills/session-tracker/SKILL.md) for operating and recovery guidance. From its installed `SKILL.md` path, resolve the absolute package directory two directories up from the skill directory. From any project, run `pnpm --dir "<absolute-package-dir>" exec tsx cli.ts --help` for the current commands; dependencies must be installed. For example, `pnpm --dir "<absolute-package-dir>" exec tsx cli.ts status` reads the current session, while `pnpm --dir "<absolute-package-dir>" exec tsx cli.ts init` creates a tracker only after the checks below. A status request alone never initializes one. The CLI requires `PI_SESSION_ID` and stores private data under `$PI_CODING_AGENT_DIR/session-tracker` (or `~/.pi/agent/session-tracker`); a configured agent directory must be absolute and outside a Git checkout. For new threads and work items use short numeric string IDs, optionally with a short prefix (for example `t01` and `p01`), never title slugs. IDs share a namespace; preserve leading zeros and existing IDs. Do not change your real session ID merely to use the tracker.

The primary orchestrator first checks the current session with `status` and `status --view actionable`. Only `Session directory does not exist` indicates an absent session; initialize it for eligible individually tracked work or an explicit `init` request, unless tracker writes are prohibited. `Session snapshot or event history is missing; session is incomplete` means the session directory exists, even if empty: stop and investigate or recover it, not initialize or overwrite it. Other read errors, including invalid storage, permissions and lock failures, also require investigation. Reuse an existing tracker after context loss. A different session ID does not inherit its state. If the original session cannot be recovered, reconcile prior state and permissions with the user instead of assuming a new empty tracker authorizes work. After compaction or resume, read both views and, when needed, `show` from the same session; verify stale facts and recover the user's end condition and index, commit and review boundaries from conversation or linked context. Ask if those limits are uncertain. Tracker state never overrides those limits.

Run `status --view full`, `status --view actionable` or `status --view attention`; add `--json` for structured output. Full includes all work items. Actionable includes `ready` work items whose owning thread is not parked, with completed prerequisites and no open or blocked handoff. A completed changes-requested review needs remediation, not approval. Actionable does not grant permission for every operation.

Threads and work items both use `ready`, `active`, `waiting`, `blocked`, `parked`, or `done`. Status is not approval. Record work details in `next`, and set `active` at dispatch. For a direct question, use work item status `waiting` with `needsHuman: true` and put the question in `next`; waiting alone may mean an external event. The flag clears on leaving `waiting`. Attention includes only such flagged waiting work items, open handoffs, and blocked handoffs with `humanAction`; a technical blocker alone is not a human decision request. Human review mode alone is neither a handoff nor approval.

For Lumiere handoffs, `review-set` maps an open handoff to `waiting` and blocked preparation to `blocked`. `review-complete` maps `approved` to `done`, `changes-requested` to `ready`, and `commented` to `waiting`; the outcome remains separate from status. A `done` dependency releases dependents unless its review is open, blocked, changes-requested or superseded; superseded releases only in explicit agent review mode.

In Pi, `/tracker guide` shows the field guide even before initialization; `/tracker ?` is an alias. `/tracker` (or `/tracker status`) opens a scrollable compact status overlay, showing the focused thread in a box with its next action and children. The compact view hides done items except ancestors of unfinished threads, and shows completion counts per section. `/tracker full` includes done items. Blocked rows list unfinished prerequisite IDs when recorded. `/tracker status --full` adds detailed fields in the existing status output. In fullscreen Pi, scroll over the overlay with a trackpad or mouse wheel. In either mode use arrow keys or Page Up/Down to scroll and Escape, Enter, or q to close it. The work item ID cell shows `● 001` for work item `001`; its thread is shown separately. The solid marker is static, and its color follows status: ready and done (success), active (accent), waiting (warning), blocked (error), and parked (muted). Ready work items with incomplete prerequisites or a blocked handoff use error; an open review uses warning. The footer counts work items by actual status, including work items in parked threads but excluding parked work items and zero counts: ready ●, active ●/○ (alternating), waiting ●, blocked ●, and done ✓, in that order. Groups are separated by two spaces, with one space before each count (for example, `● 1  ✓ 2`); it is absent when empty. Colors follow the corresponding status. `show` prints the full snapshot. Use `--reason` and `--reference` on writes to leave concise history; long evidence belongs in linked context. See the [session-tracker skill](../skills/session-tracker/SKILL.md) for recovery guidance.

The Commander CLI's root `--help` lists commands, options, views and review examples; `help <command>` shows command-specific usage. For Lumiere handoffs, `review-set` records blocked preparation or an open handoff; an open handoff generates an ID available through `show`. `review-complete` requires the matching handoff ID, revision and viewer identity. Before native mutations, discover the tool schema and ask the user to load a compatible version and rediscover if it does not support the required fields; do not silently drop them. Revisions are full lowercase SHAs or full `base..tip` ranges. Successful commands write results to stdout: snapshots as JSON for `init`, `show` and mutations, Markdown for `status` unless `--json` is set. Help goes to stdout; errors go to stderr with a nonzero exit code.

### Idle WorkItem nudges

Idle nudges default to on. Use `/tracker nudge off` to cancel pending checks,
`/tracker nudge on` to resume checks, or `/tracker nudge status` to see the
setting. Pi saves it for this session across reloads and resumes. New sessions
and forks start with nudges on. Turning nudges off does not stop a running turn.

While interactive Pi is idle, the extension checks the tracker every three
minutes. An `active` work item can prompt one visible reconciliation turn per
observed active stretch in that Pi runtime. The nudge neither changes tracker
state nor grants permission. Record an actual pause, blocker or human handoff
instead of leaving that item active. Busy Pi, pending input, a blocking UI
prompt, and an aborted run prevent a nudge. Start a new turn to resume checks
after an abort.

For an item with an attached worker, both sessions must be quiet for at least
three minutes. The worker must also have recorded a settled lifecycle marker
in its own Pi log. Workers need this extension loaded, but no worker tracker.
Missing logs, markers from a different session, and unresolved worker activity
cause the item to be skipped. This is a check of the recorded worker
association, not proof of completion or a scan of arbitrary background jobs.

### Implementation boundaries

The standalone `packages/session-tracker` application contains snapshot validation (`schema.ts` and `model.ts`), domain mutations and events (`commands.ts`), session resolution and locked persistence (`session.ts` and `store.ts`), reporting (`report.ts`), and the Commander program (`program.ts`) alongside the executable process boundary (`cli.ts`). The Pi adapter supplies session wiring, tools, display and navigation through the package entry point. `runProgram(argv, env, handler)` returns captured stdout, stderr and exit code without exiting or writing process streams; tests can inject a handler or use the real one in-process. Unsupported snapshots are not normalized or rewritten.

### Scratch walkthrough

This disposable example uses separate shell processes for every CLI invocation. Substitute the absolute package directory resolved from the installed skill; it can run from any project. It writes only to a temporary directory outside the checkout and removes it on exit; do not replace the scratch IDs with a real session. Simulated statuses are not actual implementation or reviews.

```bash
(
  set -eu
  export PI_CODING_AGENT_DIR="$(mktemp -d)" PI_SESSION_ID=trace-mixed
  trap 'rm -rf "$PI_CODING_AGENT_DIR"' EXIT
  tracker() { pnpm --dir "<absolute-package-dir>" exec tsx cli.ts "$@"; }
  tracker init
  tracker thread-create '{"parent":null,"id":"t01","title":"Main work","status":"active","next":"Continue independent work item"}'
  tracker thread-create '{"parent":null,"id":"t02","title":"Follow-up","status":"parked","next":"Investigate later"}'
  tracker focus t01
  tracker focus t02
  tracker focus t01
  tracker work-item-create '{"id":"01","title":"Review preparation","thread":"t01","status":"blocked","statusNote":"Review preparation blocked: no index writes; no review open","next":"Obtain permission before review preparation"}'
  tracker work-item-create '{"id":"02","title":"Independent work","thread":"t01","status":"ready","next":"Implement and review independently"}'
  tracker work-item-create '{"id":"03","title":"Dependent work","thread":"t01","status":"ready","dependsOn":["02"],"next":"Follow independent work"}'
  tracker status --view actionable
  tracker show
  # Simulate completing permitted independent work, not a real review.
  tracker work-item-update 02 '{"status":"done","statusNote":"Independent verification and review simulated"}'
  tracker status --view actionable

  # A separate bounded-scope example: 03 is outside the permitted work.
  export PI_SESSION_ID=trace-scope
  tracker init
  tracker thread-create '{"parent":null,"id":"t01","title":"Bounded scope","status":"active"}'
  tracker work-item-create '{"id":"02","title":"Authorized work","thread":"t01","status":"done"}'
  tracker work-item-create '{"id":"03","title":"Later work","thread":"t01","status":"ready"}'
  tracker status
  tracker status --view actionable
)
```

In the mixed example, 01's review preparation is blocked by the index boundary, not an open review or a claimed human action. 02 is independently runnable within the assumed user permission; its simulated progress does not remove 01's blocker. The dependent 03 is recorded before dispatch but becomes actionable only when 02 completes. The fresh `show` invocation recovers focus t01, return trail t02, and parked t02's next action. `return` switches to the most recent return point; use it only when appropriate, not just because a thread is parked.

In the separate scope example, 02 is complete for the simulated agent-reviewed scope. Both full status and actionable status show 03 as ready, but that does not permit work outside the user's scope. These commands exercise persisted recovery across CLI invocations, not an actual Pi compaction or human review. The statuses are illustrative inputs, not proof of real work.

## Working tracked work items

1. On approval, immediately record every approved tracked thread, work item and dependency, creating referenced records first or adding edges afterward. Verify `show` and actionable views against the whole plan before dispatch. On resume, results and handoff, reconcile existing records and dependencies rather than duplicating them. Recover the current focus and reconcile changes since the last work. Proceed with actionable work items within the user's agreed scope; no additional per-work item permission is needed. Respect restrictions on specific actions.
2. Mark each dispatched work item `active` and put the work details in `next`. On verified implementer launch record `worker: {delegationId, sessionId}` with the full Pi session ID; do not overwrite it for a reviewer or fork without an explicit ownership change; recover worker status before retrying. Follow the [worker lifecycle](../../orchestrate/skills/orchestrate/SKILL.md#launch-and-follow-up). Dispatch independent work in parallel. Record progress as it happens. Have a separate agent review the verified diff; fix findings and repeat as needed.
3. Use [request-user-review](../../review/skills/request-user-review/SKILL.md) for each human handoff. For working-tree reviews, follow the skill’s work-item-update instructions. For verified pinned Lumiere handoffs, `review-set` records an open handoff with absolute worktree, branch, full `base..tip` revision, window, checks, next and `lumiere: {target, windowId, paneId}`. The target is `commit:<full-tip-sha>` and the IDs are the verified viewer window `@N` and pane `%N`, not the agent pane. Capture the generated handoff ID. Complete using `review-complete` with that exact ID, revision and Lumiere object and the actual evidenced outcome. Record a fresh identity for each round; a closed window is not approval. Keep prior reviews distinct when the diff changes.
4. Follow the [orchestrate handoff rules](../../orchestrate/skills/orchestrate/SKILL.md#step-5--collect-and-synthesize): continue permitted runnable work, record actual human actions separately from planned review, and report scoped blocks and actionable handoffs. The orchestrator handles branch integration separately.

## Choosing what to review

Use your judgment within the user's permissions and repository rules. Decide separately whether a work item can stand alone and whether a person should review it. Record the choice and a short reason. An unset choice is undecided, not permission to skip review.

Keep commits focused so a reviewer can ask for a smaller range. Related commits may share a human handoff when they answer one question. Record the exact range and work item IDs, not just the branch. If a work item cannot safely land alone, name its companions. This is a planning note, not permission to merge.

Agent-only work items still need verification and independent review. Record that result without claiming human approval. If the user changes the grouping or review choice, retain the original decision in history.

## Remembering detours

If a new idea B comes up during A, answer incidental questions directly. Park substantive follow-ups with a next action and a link back to A. Switch focus only if the user changes direction. Preserve A's return point and revisit it when B ends. A tangent is not automatically a prerequisite.

## Where information goes

- **Snapshot:** current status, optional one-sentence statusNote, next action and references. A status request reads this; a refresh first verifies the underlying facts.
- **Markdown:** link to an existing document such as DISCOVERY.md#workitem-03 when it already owns the findings. Otherwise create a private session-local context file only when needed. Use stable headings such as “WorkItem 03” and link to context.md#workitem-03. Keep decisions, evidence and unresolved questions there, not a second status table.
- **Local event history:** record transitions and brief reasons automatically. Use the transcript for the full discussion.

See the [MVP task](../../../../docs/tasks/019-build-the-session-tracker-mvp/TASK.md) and [evaluation questions](../../../../docs/tasks/019-build-the-session-tracker-mvp/EVALUATION.md).

## Testing skill discovery

The installed toolkit loads this skill by default; no extra flags or personal Pi
configuration are needed. Standalone package installation is optional; do not
load it alongside the toolkit, which can cause duplicate resources.

For a worktree discovery test, set `TOOLKIT` to the absolute worktree path and
launch Pi with the three explicit skill directories:

```bash
pi --no-skills --skill "$TOOLKIT/packages/pi-cli/task/skills" --skill "$TOOLKIT/packages/pi-cli/select-model/skills" --skill "$TOOLKIT/packages/pi-cli/session-tracker/skills"
```

Check startup diagnostics, then try `/skill:session-tracker status` to read the
current tracker. It must not initialize an absent tracker. Use
`/skill:session-tracker init` only when explicitly requesting initialization,
after the checks above. This checks discovery, not a real compaction.

In an interactive Pi TUI, `/tracker open <work-item-id> [worker|review]` navigates without changing tracker state. If both targets are recorded, omitting the target prompts for a choice. Worker navigation requires idle Pi and Squire's registered `/delegate-open`; Squire verifies the live delegate. Review navigation supports only an open Lumiere handoff in the current macOS tmux session, with the standard pinned `lumiere diff` invocation and a matching foreground viewer, worktree, pane and window. Missing, stale, ambiguous or unsupported targets are refused; inspect the handoff and open it manually instead. It never starts a viewer or sends terminal keystrokes.

### Moving a tracker after a conversation fork

Stop the original Pi session, fork its conversation into a new session in the desired
worktree, and in that **new** session run `/tracker move --from <old-session-id>`.
This previews the move without writing. Run the same command with `--apply` and
confirm interactively to move the entire tracker (not clone it). Check `/tracker full`
afterward. Existing or incomplete destination trackers are refused; the preview's
revision is rechecked at confirmation. This is same-machine and same-agent-directory
only. Mail can detect a live original, but may be incomplete: you must ensure it is
stopped yourself. Worker and review links are historical until independently
re-verified; the move does not reparent Squire or make old workers current dispatches.

Same-repository Workspace group and responsibility are carried forward when possible,
unless the new session explicitly chose its own. Workspace handoff can fail separately
after the tracker has moved, including outside Git. If needed, join manually with
`/tracker workspace join NAME [responsibility]`. No move happens automatically.
