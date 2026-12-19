---
name: session-tracker
description: Use the bundled Session Tracker CLI (not a registered tool or extension) to track and recover individually managed patches as primary orchestrator, or handle explicit tracker commands and status requests.
---

# Session tracking and recovery

This reference is for the primary orchestrator coordinating individually tracked
patches. The tracker is a local aid, not a dispatcher or a source of permission.
Children report their scoped results; the primary maintains the tracker. Do not initialize it from discovery, ordinary chat, one-off delegation, or for children. An explicit tracker status or command request can use this skill without starting a tracked batch.

## CLI from any project

Resolve the absolute path of this installed `SKILL.md` from Pi's advertised skill
location. Its directory is `.../packages/session-tracker/skills/session-tracker`;
the package directory is **two directories up** from that skill directory.
Substitute that absolute package directory below (not the current project, and
not an assumed `TOOLKIT` variable). Use the existing `PI_SESSION_ID` and
`PI_CODING_AGENT_DIR` when set; never change identity just to find a tracker.
The package's dependencies must be installed.

```bash
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts --help
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts status
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts status --view batch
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

## Deleting a tracker

Only delete on an explicit human request to delete the current session tracker;
status requests, batch-clear, and routine cleanup are not deletion requests. Never
change session identity to find or delete a tracker. Run `clear` first and show
the human the session ID, path and scope. Deletion is irreversible and includes
tracker notes and history; external referenced files and other sessions remain.
`clear` is limited to valid flat private storage. Unexpected subdirectories or
symlinks require manual inspection; stop and report them, and do not bypass
validation. After the human requests deletion and sees the preview, run `clear --confirm <session-id>`
using the exact ID from that preview. If identity, intent or scope is uncertain,
stop and ask. Report errors without initializing or retrying against another identity.

## Batch entry and recovery

At batch entry, check for an existing tracker for the **same** `PI_SESSION_ID`
and agent directory before initializing. Use `status` and `status --view batch`
to recover focus, return trail, patch state and recorded authorization; use
`show` for the full snapshot. Only the diagnostic `Session directory does not
exist` identifies an absent session: after confirming this is an eligible new
tracked session or the user explicitly requested initialization, use `init`. A missing snapshot or history in an existing
session directory (even an empty one) is incomplete, not absent; stop and
investigate or recover it without initializing or overwriting. For any other
read error, including invalid storage, permissions or lock failure, stop and
resolve it. A new session ID
has separate state; it does not inherit the old session's tracker. Recover the
original session identity and directory when possible. Otherwise ask how to
reconcile the prior state and permissions before creating a new record; do not
infer authorization from a missing ledger.

After compaction or resume, reread these views from that same session and
reconcile them with the user's current instructions and relevant evidence.
Recorded state may be stale: `status` is not a live verification. Recover the
agreed end condition, permitted work and index, commit and review boundaries
from the conversation or linked context; ask if uncertain. Batch membership
records patch authorization, not permission for every action. Readiness is not
authorization. Use the next action and parked threads to resume, not to expand
the scope. The tracker is read on demand, not injected each turn.

Record meaningful changes as they occur: focus and return points, patch status,
next actions, blockers, batch authorization, and review decisions with reasons
and evidence references. Keep longer context in linked Markdown, not a second
status table. Confirm actual review and approval separately from plans; a
blocked review preparation is not an open review. Continue other independent,
authorized runnable work within the agreed boundaries. A changed diff needs
fresh review; an agent review does not constitute human approval.

For a human handoff, follow [request-user-review](../../../../skills/request-user-review/SKILL.md)
only when its prerequisites and permissions are met. Carry the patch ID,
worktree, branch, exact reviewed revision or range, checks, confirmed review
window and feedback location, and outcome in the handoff context as available;
never invent a window, feedback path or approval. The tracker does not manage
branch integration or grant merge permission.

For CLI commands and a reproducible scratch walkthrough, see the
[session tracker guide](../../../../docs/SESSION-TRACKER.md). The CLI operates on
the current session only; consult `--help` for the current interface.
