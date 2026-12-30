# Session tracker

A standalone library and CLI (Node.js 22.12 or newer) for disposable session memory: subjects, focused work with completion conditions, detours, decisions and next actions. TASKs are separate durable, collaborative, Git-backed specifications and artifacts. A tracker status or initialization never grants permission to act. This package has no Pi runtime dependency.

Unsupported snapshots are never reset or rewritten. Stop all writers and preserve the original. Copy `snapshot.json` and `events.jsonl` together with private modes under a separate root. Never copy or remove a live lock or edit the version. Use the writer-compatible previous tool on the inactive copy to validate the matched history. Do not initialize over unsupported data.

## Development and standalone installation

Workspace exports point to TypeScript source for Pi and TypeScript-aware development; Node alone cannot run that source. After a frozen workspace install, run the development CLI from the repository with `pnpm --dir packages/pi-cli/session-tracker exec tsx cli.ts --help`. The packed package instead exports compiled JavaScript and a native Node executable. To create an independently installable archive (the prepack hook builds JavaScript and declarations):

```sh
scratch="$(mktemp -d)"
pnpm --filter @good-idea/session-tracker pack --pack-destination "$scratch"
cd "$scratch"
npm init -y
npm install ./good-idea-session-tracker-0.1.0.tgz
PI_CODING_AGENT_DIR="$scratch/agent" PI_SESSION_ID=demo ./node_modules/.bin/session-tracker init
PI_CODING_AGENT_DIR="$scratch/agent" PI_SESSION_ID=demo ./node_modules/.bin/session-tracker show
# When finished, leave the directory and remove "$scratch".
```

Choose a private absolute storage directory outside Git and a real session ID. `PI_CODING_AGENT_DIR` and `PI_SESSION_ID` remain CLI compatibility names, but no Pi installation is required. The public library accepts explicit `{ root, sessionId }`, where `root` is the absolute tracker directory (normally `<agent directory>/session-tracker`):

```js
import { executeTracker } from '@good-idea/session-tracker'
const identity = { root: '/private/location/session-tracker', sessionId: 'my-session' }
const snapshot = await executeTracker({ type: 'show' }, identity)
```

Public filesystem operations validate the explicit identity and path. Storage requires a private POSIX local filesystem and is disposable memory, not a shared or durable database. Run `pnpm --filter @good-idea/session-tracker smoke:pack` after an offline-capable frozen install to check a packed consumer and executable in an unrelated directory.

## Session guidance

Guidance is stored separately from work items, with generated IDs, a short
single-line `text` and `scope`, optional `source` and `references`, lifecycle
status and an independent review flag. Existing v2 snapshots remain readable.
Use the real ID returned by the first command; `g1` below is illustrative.

```sh
session-tracker guidance-add '{"text":"Verify intended audience","scope":"session","source":"user correction"}'
session-tracker guidance-list
session-tracker guidance-update g1 '{"text":"Verify examples for the intended audience"}'
session-tracker guidance-review g1
session-tracker guidance-dismiss g1 # or guidance-supersede g1
```

The list includes active, superseded and dismissed entries; filter active
entries including reviewed ones when recovering. Review keeps guidance active;
meaningful edits reset review. Update can clear optional fields with
`'{"clear":["source","references"]}'` or null. Mutations append history
under the same lock and do not change task focus or readiness. Guidance is
session data, not authorization or a durable project rule.
