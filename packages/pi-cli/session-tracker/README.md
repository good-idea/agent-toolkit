# Session tracker Pi adapter

The extension and skill use the standalone [session tracker application](../../session-tracker/README.md) for threads, work items and reviews. Load the toolkit package for Pi tools, `/tracker`, footer and navigation. After `pnpm install --frozen-lockfile`, the development CLI fallback works from this directory: `pnpm exec tsx cli.ts --help`. See the [guide](docs/SESSION-TRACKER.md).

TASKs are durable, collaborative Git-backed specifications and artifacts; the tracker is disposable session memory for subjects, steps, detours, decisions and next actions. Status and initialization grant no permission to act. Unsupported snapshots are never automatically reset: stop all writers and preserve the original. Copy `snapshot.json` and `events.jsonl` together with private modes under a separate root; never copy or remove a live lock or edit the version. Use the writer-compatible previous tool to validate the matched history on the inactive copy.

Tracked orchestration and human handoffs use the separately advertised `orchestrate` and `request-user-review` skills. See [questions to explore](docs/QUESTIONS.md).
