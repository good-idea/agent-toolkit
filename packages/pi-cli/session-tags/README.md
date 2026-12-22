# Session tags

Pi extension for automatic initialization and the agent `session_tags` tool.
Load the toolkit as a Pi package, or try `pi -e ./packages/pi-cli/session-tags/extensions/index.ts`.
`/tags` manual commands are deferred.

## Defaults

Only sessions **without saved tagging metadata** merge these sources, in order:

1. `<cwd>/.pi/session-settings.json`: `{ "tags": [] }`
2. `<cwd>/.env`: literal `PI_SESSION_TAGS`
3. Process `PI_SESSION_TAGS`
4. A parent snapshot captured at child creation.

Tags are opaque, case-sensitive whole strings; edges are trimmed, empty strings
omitted, and duplicates removed. No naming convention or task identity is inferred.
Track project settings so Git worktrees receive them. Each child's actual working
directory supplies its local defaults; inheritance does not need worktree scripts.
Personal `tags` are never a default source.

Environment values are comma-separated. JSON/tool arrays contain whole strings
(including spaces or commas). Only the target assignment in `.env` is parsed:

```dotenv
# Optional export and spaces around = are accepted.
export PI_SESSION_TAGS = 'project,task__012' # comment
```

Supported values are single-line bare, single-quoted, or double-quoted literals.
Quotes have no escape syntax; backslashes and `$` stay literal, with **no variable,
command, or shell expansion**. Bare values cannot contain quotes; a whitespace-led
`#` starts a comment. Quoted values may be followed only by whitespace/comments.
Duplicate assignments use the last value, including an empty assignment. Unrelated
lines are ignored, even if malformed. The file is never sourced and nothing is
copied into `process.env`. Malformed target lines/settings fail closed, with
sanitized diagnostics that do not print paths, parser input, or other values.
This reduces accidental exposure, not an OS sandbox preventing independent reads.

## Tool and authorization

```typescript
session_tags({ action: 'inspect' })
session_tags({ action: 'add', tags: ['project__task-012__subtask-002'] })
session_tags({ action: 'remove', tags: ['old'] })
session_tags({ action: 'replace', tags: [] })
```

Success returns `{ sessionId, tags, changed }` as text, details, and schema-declared
`structuredContent` (also useful to CodeMode). Invalid/unavailable state, denied
changes, missing confirmation UI, and cancelled/stale operations fail the tool.

Every agent mutation, including a no-op, requires `hasUI` and affirmative
`ui.confirm` by default. TUI and RPC can confirm; print/JSON cannot. Only an
explicit user-owned setting in `$PI_CODING_AGENT_DIR/session-settings.json`
(default `~/.pi/agent/session-settings.json`) may authorize unattended **additions**:

```json
{ "allowUnattendedAdditions": true }
```

Directory resolution uses Pi's exported `getAgentDir()`: a leading `~` is expanded
and an empty `PI_CODING_AGENT_DIR` falls back to the personal default, never the
working directory.

This is an opt-in example, not installed/enabled by the toolkit. Project settings,
`.env`, personal `tags`, and skill text grant no permissions. Removals/replacements
always require confirmation, even with this opt-in. Authorization is reread for
each addition; malformed personal settings do not authorize changes. No external
personal settings are written by this extension. Mutations serialize the whole
read/authorization/confirmation/write sequence. Session changes and aborts are
checked after awaits; concurrent external snapshots invalidate pending approval.

## Persistence and forks

Stable transcript contract:

```json
{
  "type": "custom",
  "customType": "agent-toolkit.session-tags",
  "data": { "version": 1, "tags": ["project"] }
}
```

Pi supplies entry IDs, parent links, and timestamps. Custom entries are excluded
from model context. Tags are **whole-session** metadata: the latest matching entry
in `SessionManager.getEntries()` append order wins across all branches, not the
latest timestamp or active branch. Saved `[]` prevents default reapplication.
An invalid latest snapshot is rejected, not replaced by defaults/older metadata.

Initialization completes during `session_start`, before the first turn. Metadata
is reread after asynchronous defaults IO: a concurrently appended snapshot
(including `[]`) is preserved/published, while an invalid one is rejected rather
than overwritten. This recheck also runs if defaults IO fails: valid saved
metadata takes precedence, while absent metadata retains the sanitized
configuration failure. Resume,
reload, and tree navigation reconstruct saved state. Forks/clones preserve tagging
state actually copied by Pi; if the copied history has none, they initialize local
defaults. The extension never carries the source session's current tags into an
uncopied fork. Pi copies an active branch for `/clone`/branch forks, so copied
snapshots may differ from the source's latest whole-session snapshot.

Ephemeral sessions retain only in-memory metadata and cannot support later
transcript discovery. Even persistent sessions may have a prospective file path
but **no file until a conversation message triggers Pi's delayed flush**; appending
custom metadata alone does not force that flush. The extension does not rewrite
transcripts or maintain an external database.

## Sub-agent lifecycle

Squire fresh delegates receive a snapshot of the direct parent's current
whole-session tags through its synchronous `session:launch` hook. A random
one-use token (not tags) travels in the child environment; the snapshot lives
briefly in a private `session-tags-handoffs` directory under the Pi agent
directory. The child matches its session ID and `PI_DELEGATE_PARENT` against
the snapshot before consuming it. Old abandoned files are removed on later
handoff activity. Resumes and forks do not receive a new snapshot; saved child
metadata, including `[]`, always wins. Missing extensions, failed launches,
identity mismatches or inaccessible storage can prevent inheritance; diagnostics
are sanitized. The transport assumes the agent directory is private and shared
between the two processes, and is not a sandbox against the same OS user.
Inherited tag values are not placed in launch arguments or environment; ordinary
`PI_SESSION_TAGS` defaults can still come from the environment. Normal local defaults
still merge for new sessions.

### Legacy in-process adapter

Verified against Pi 1.0.0 and `@gotgenes/pi-subagents` 21.9.3 source/SDK contracts:
children run in-process with independent extension event buses. The launcher emits
`subagents:child:session-created` synchronously before binding; child
`session_start` handlers finish before `subagents:child:bound` and the first turn.
An extension-owned `Symbol.for` registry shares plain snapshots across module
instances, while separate shared signals synchronously refresh the parent's authoritative
transcript before child-creation snapshot capture and ask each child to read its
actual active tools at `bound`. Inspection also republishes externally appended
snapshots. Invalid parent metadata/context invalidates its publication and warns
about missing parent state; older values are not inherited. Plain ownership
tombstones prevent superseded runtime callbacks from resurrecting invalid state;
callbacks/context remain owner-local and their signal listeners are cleaned up. No process environment mutation, dispatch replacement, or allowlist
bypass is involved. Child creation freezes parent tags; subsequent changes do not
retag existing children, parents, or siblings. Saved child state takes precedence.
Nested inheritance works when a launcher provides the same lifecycle contract;
that launcher denies its own dispatch tools in children, so ordinary
recursive dispatch through those tools is not enabled by this integration.

Children inherit loaded extensions by default, subject to resource/trust and
package-exclusion settings. Missing parent state and missing child initialization
produce warnings via UI notifications or headless
stderr (never JSON stdout). If the tagging extension is absent in the parent too,
there is no observer to diagnose anything. Do not assume an excluded child was
successfully tagged. Child shutdown releases runtime state/listeners; the launcher's
`disposed` event is a fallback when binding/shutdown failed. A surviving extension
factory recreates its adapter at the next session start.

**Installed default agent allowlists exclude `session_tags`**, including
`general-purpose` (omitted `tools` resolves to built-ins, despite a misleading
source comment). Automatic metadata initialization is independent of tool exposure;
agent-requested additions require the tool to be explicitly allowed. With user
approval, create a definition such as `.pi/agents/tagged-worker.md`:

```markdown
---
name: tagged-worker
description: Worker with session tagging access
tools: read, bash, edit, write, grep, find, ls, session_tags
---

Before starting work, use session_tags to add the whole tag string supplied in
my assignment. If permission is denied or the tool is unavailable, report it.
```

This does not grant unattended permission; use confirmation or separately approve
the personal opt-in. Prompt-requested additional tags are not guaranteed before
the first model call. No existing definitions or third-party files are modified.

## Verification

`pnpm type-check`, `pnpm lint`, and `pnpm test` include this extension. Type checking
uses the real pinned Pi declarations without imposing checks on older extensions;
lint uses repository-wide Biome and ShellCheck, with formatting checked separately
by dprint/shfmt (`just ci`). Tests use real SessionManager
persistence/context/forks, real SDK binding/allowlist/nested execution, and narrow
UI/lifecycle doubles for concurrency and permissions. No live model-driven
third-party dispatch, terminal interaction, or RPC client round trip is exercised;
those remain rollout checks. Discovery/search/accounting are separate work.

Independent review additionally reported an offline run of the installed
`createSubagentSession` factory: real loader/binding with substituted environment
discovery and prompt/model-runtime boundaries yielded `['child-local',
'parent-only']` without a prompt/model call. That machine-installed source test is
not persisted in the portable suite (the third-party package is not a declared
test dependency), and is not live worktree/model/UI verification.
