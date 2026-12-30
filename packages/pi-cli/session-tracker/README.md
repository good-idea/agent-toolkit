# Session tracker Pi adapter

The extension and skill use the standalone [session tracker application](../../session-tracker/README.md) for threads, work items, session guidance and reviews. Load the toolkit package for Pi tools, `/tracker`, footer and navigation. After `pnpm install --frozen-lockfile`, the development CLI fallback works from this directory: `pnpm exec tsx cli.ts --help`. See the [guide](docs/SESSION-TRACKER.md).

TASKs are durable, collaborative Git-backed specifications and artifacts; the tracker is disposable session memory for subjects, steps, detours, decisions and next actions. Status and initialization grant no permission to act. Unsupported snapshots are never automatically reset: stop all writers and preserve the original. Copy `snapshot.json` and `events.jsonl` together with private modes under a separate root; never copy or remove a live lock or edit the version. Use the writer-compatible previous tool to validate the matched history on the inactive copy.

Tracked orchestration and human handoffs use the separately advertised `orchestrate` and `request-user-review` skills. See [questions to explore](docs/QUESTIONS.md).

## Workspace overview

In Pi, `/tracker workspace` shows a live-refreshing repository overview while the TUI is open. Use `--by worktree`, `--group NAME`, or `--self` to change the view. Join with `/tracker workspace join NAME [responsibility]`, leave with `/tracker workspace leave`, and record a temporary worker’s parent integration destination branch (not its checkout branch) with `/tracker workspace target DELEGATION BRANCH`. See the [workspace guide](docs/SESSION-TRACKER.md#workspace-overview) for tools, behavior and verification limits. Workspace is a Pi feature, not a standalone CLI or Roam adapter.

## Session guidance

Use `/tracker guidance` to see active guidance and its unreviewed count,
`/tracker guidance add <text>` to capture session-scoped guidance, and
`/tracker guidance review` to see pending entries for discussion. After a
disposition, `/tracker guidance review <id>` records review without deactivating
the entry. The normal overlay shows a compact subset. The agent can list or
manage entries with `tracker_guidance`; `tracker_status` brief includes exact
active and unreviewed counts. See the [guidance workflow and examples](docs/SESSION-TRACKER.md#session-guidance).
