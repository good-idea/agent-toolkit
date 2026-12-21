---
id: "019"
title: "Build the Session Tracker MVP"
slug: "build-the-session-tracker-mvp"
type: "feature"
status: "completed"
estimate: null
milestone: null
created: "2026-12-16"
updated: "2026-12-20"
scope: "session-tracker"
---

# Build the Session Tracker MVP

## Summary

Originally tracked as #017; existing implementation commits retain that historical reference. Give a primary orchestrator a durable, session-local way to coordinate reviewable patches, remember unfinished threads and report status without rebuilding a ledger from chat. See the [workflow guide](../../SESSION-TRACKER.md) and [MVP evaluation questions](EVALUATION.md).

## Scope and verification

Plan the focused diffs within each area as work starts. These are planning groups, not a requirement for one branch or commit per group.

### 01 — Storage and CLI

- [x] Provide small commands to initialize, read and update a session-local JSON snapshot outside the repository. Validate IDs, statuses and references; preserve leading zeros and reject malformed writes. Verify safe updates, session isolation and resume.
- [x] Record focus, threads and patches. Support parent, raisedDuring and dependsOn relationships, optional task references, statusNote, next action and Markdown references. Preserve the return point when focus changes. Keep long notes out of JSON.
- [x] Represent review choice (agent-only or human) independently of whether a patch can stand alone or needs companion patches. Leave unassessed choices unset. Record the reason and later corrections in history. Show the choice in reports; do not count agent-only completion as human approval.
- [x] Automatically append a timestamped event for meaningful updates, including the affected ID, transition and optional reason or evidence reference. Cover focus, review, approval and reopening. Keep history local and separate from the snapshot. Test failed writes and make any history gap visible.

Focused patches, in order:

| ID  | Patch                     | Review boundary                                                                                                                                                                                    |
| --- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01a | Snapshot model            | Validate the saved shape, relationships and return trail without enforcing a statechart.                                                                                                           |
| 01b | Storage and event history | Persist private session snapshots and record revisions. A snapshot/history gap must be visible and must not be silently overwritten. Test resume, contention and failure recovery with real files. |
| 01c | CLI                       | Operate on the current session with small explicit commands for creation, updates and focus. Verify commands end to end in disposable session directories.                                         |

### 02 — Status reporting

- [x] Generate Markdown and JSON from the snapshot. Show stable IDs, status, optional brief note and next action. Support full, actionable and human-attention views. Ready patches are actionable when their owning thread is not parked, their prerequisites are complete, and no handoff is open or blocked. Actionability does not grant permission.
- [x] Demonstrate that status reads do not require Git, transcripts or long notes. A refresh means the orchestrator verifies external facts before updating records.

### 03 — Orchestration and review

- [x] Load tracking guidance only for the primary orchestrator coordinating individually tracked patches. No always-on prompt, child updates or activation for one-off delegation. Live tracker state and linked context were recovered after compaction in 017 and 018 sidebar fresh trials, tested off-project, without injecting the ledger every turn.
- [x] Document the permitted work loop and independent implement, verify, review and remediate cycles, including the [human review handoff](../../../skills/request-user-review/SKILL.md). When active, record patch ID, worktree, branch, reviewed SHA or range, window, Tuicr path when confirmed, checks and outcome. A live standalone handoff without an active tracker was not observed; evaluate it separately in [task 021](../021-evaluate-session-tracker-usage/TASK.md).
- [x] Verify the observed boundary case: 02 is complete, 03 was unqueued under the former tracker model, and wording to leave the index alone blocks review preparation that needs index changes, not otherwise permitted development. Do not infer the user’s scope from that historical queue state or treat a ready patch as permission to work outside that scope or infer permission to touch the index. Mixed blocked-handoff cases were exercised in `packages/session-tracker/tests/workflow.test.ts` and in-session without touching staged docs; distinguish a planned review from an open review and actual human action.
- [x] Demonstrate independently reviewed patches on one branch and a revised patch needing fresh review: 01a received changes requested and a fresh review, while 09g and 09h were independently agent-reviewed. Approval attaches to the reviewed diff. Branch integration is outside the tracker: no merge records, statuses or automation.
- [x] Finish the usage guide with tested commands, update relevant skill references and run repository checks.

### 04 — Refactor and CLI boundary

Patch group 04a–e separates the existing tracker into validation/model, domain commands and events, session resolution and persistence, reporting, and a Commander program adapter with a thin process entry point. The adapter supports in-process invocation with an injectable handler and captured stdout, stderr and exit code; the real handler retains locked storage. See the [guide](../../SESSION-TRACKER.md#implementation-boundaries) for usage and view semantics. Legacy batch metadata is discarded on read without changing statuses; current snapshots do not carry it. Named trackers remain deferred. Compaction and fresh-session trials and manual acceptance were performed; limitations of individual review scenarios remain noted below.

## Deferred follow-up

- [ ] After the MVP establishes default session-local storage and CLI behavior, consider the separate [named trackers follow-up](subtasks/001-named-trackers/SUBTASK.md). It adds explicit `--tracker NAME` selection within the current session; it is not required for or included in this MVP. The default tracker remains unchanged, with no implicit sticky selection, nested traversal, cross-session access, or automatic aggregation.
- [ ] Study real-world usage separately in [task 021](../021-evaluate-session-tracker-usage/TASK.md); named trackers do not delay MVP completion.

## Closeout

- [x] Created [task 021: Evaluate Session Tracker usage](../021-evaluate-session-tracker-usage/TASK.md) against [EVALUATION.md](EVALUATION.md), distinct from [the parked Notepad review](../020-review-session-notepad-usage-and-context-recovery/TASK.md).

Do not implement a statechart, automatic dispatch, polling or Notepad changes in this task.

---

## Postmortem

**Models:** gpt-6.3-astra, gpt-6.2-sol; helpers gpt-6.1-terra.

**Cost:** Full session cost unavailable.

**Learnings:**

- Live Pi at 78 columns and CLI trials exposed presentation and shared-interface issues that isolated tests alone did not. Compaction and fresh-session trials exercised recovery and discovery; broader usage remains research, not proof of every workflow.
- Simplifying statuses made the state easier to read; preserve history and read compatibility for the old vocabulary rather than silently discarding prior work.
- The reported suite passed 336 tests. The human approved MVP completion; no merge is claimed.
- Historical task and commit references use #017. A live standalone review without an active tracker remains unobserved and is a usage-study question, not evidence of an observed handoff.
