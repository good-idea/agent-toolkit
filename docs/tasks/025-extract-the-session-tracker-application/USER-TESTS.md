# 025 · Usability review

[Task](TASK.md) · [Discovery](DISCOVERY.md) · [Merge and review rules](../../milestones/002-session-tracker-v1/MILESTONE.md#merge-and-review)

**Goal:** Use WorkItem terminology in Pi and the same tracker from a terminal without Pi. TASKs are durable Git artifacts; tracker state is disposable memory, not permission. Version 2 deliberately rejects v1; there are no old Patch command aliases or Tuicr reviews.

## Evidence before Joseph's pass

On `main` 93b505d plus this task (implementation head f417cee), CI passed 417 tests in 33 files, type/lint/format, manifest, scopes, hook tests and redacted secret scanning; the tracker project independently passed 197 tests. A clean Git archive passed frozen offline install, `pi:check`, package smoke, and offline real Pi loading before any standalone dist build. A packed offline consumer without Pi on PATH exercised the bin and library together. Real Pi 1.10.0 with isolated storage and a scripted offline fixture exercised native tools, shared CLI state, resume, overlay, footer and guide; automated coverage checks the return trail. Real Lumiere 0.4.3 in disposable macOS tmux distinguished working-tree and pinned content, navigated to the recorded review pane, completed a fresh round, and rejected stale-round and wrong-viewer completions without changing snapshot or history. Packed CLI v1 read/update/init rejection preserved both files byte-for-byte.

These are technical checks, not Joseph's usability approval. Live model/Squire, agent-attached Lumiere feedback, worker navigation and wider TUI controls remain unverified by this pass; no human review has already been requested in a viewer.

## Scratch setup

Requires Node 22.12+, mise, Git, an offline-populated pnpm store, and Pi for the interactive part; Lumiere and macOS tmux for the viewer part. Run from this task's worktree. No personal Pi configuration or session is copied. Keep this shell open; all paths below are disposable and outside Git.

```bash
export TOOLKIT="$PWD"
export SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/tracker-025.XXXXXX")"
chmod 700 "$SCRATCH"
export PI_CODING_AGENT_DIR="$SCRATCH/agent"
export PI_SESSION_ID="$(node -e 'console.log(require("node:crypto").randomUUID())')"
mkdir -p "$PI_CODING_AGENT_DIR" "$SCRATCH/consumer" "$SCRATCH/fixture"
MISE_TRUSTED_CONFIG_PATHS="$TOOLKIT" mise exec -- pnpm install --offline --frozen-lockfile
MISE_TRUSTED_CONFIG_PATHS="$TOOLKIT" mise exec -- pnpm pi:check
MISE_TRUSTED_CONFIG_PATHS="$TOOLKIT" mise exec -- pnpm --filter @good-idea/session-tracker pack --pack-destination "$SCRATCH"
cd "$SCRATCH/consumer"
printf '{"private":true}\n' > package.json
MISE_TRUSTED_CONFIG_PATHS="$TOOLKIT" mise exec -- pnpm add --offline --ignore-scripts "$SCRATCH"/good-idea-session-tracker-*.tgz
export TRACKER="$SCRATCH/consumer/node_modules/.bin/session-tracker"
"$TRACKER" init
"$TRACKER" thread-create '{"id":"01","title":"Password reset","parent":null,"status":"active","next":"Investigate"}'
"$TRACKER" thread-create '{"id":"03","title":"Passkeys later","parent":null,"status":"parked","next":"Discuss later"}'
"$TRACKER" work-item-create '{"id":"02","title":"Investigate reset","thread":"01","status":"ready","next":"Inspect requirements"}'
"$TRACKER" focus 01
"$TRACKER" status --view actionable
```

Expected: 02 is actionable; parked 03 does not change focus. The executable uses only the packed application and its dependencies, not Pi. `"$TRACKER" --help` and `"$TRACKER" help work-item-create` show current commands and fields.

- [ ] The terminal output is understandable and uses WorkItem, not Patch; CLI help contains no Tuicr action.

## Disposable viewer fixture

Before starting Pi, create two commits and an uncommitted marker (these Git writes affect only the scratch fixture):

```bash
cd "$SCRATCH/fixture"
git init -q
git config core.hooksPath /dev/null
git config user.name 'Scratch Reviewer'
git config user.email 'scratch@example.invalid'
printf 'base\n' > example.txt
git add example.txt && git commit -qm base
export BASE="$(git rev-parse HEAD)"
printf 'pinned marker\n' >> example.txt
git add example.txt && git commit -qm pinned
export TIP="$(git rev-parse HEAD)"
printf 'working-tree marker\n' >> example.txt
printf 'base=%s tip=%s\n' "$BASE" "$TIP"
```

## Pi: same identity and state

Open a scratch session with `sesh connect "$SCRATCH/fixture"`; in its shell, export the same `TOOLKIT`, `SCRATCH`, `PI_CODING_AGENT_DIR`, and `PI_SESSION_ID` values printed by the setup shell (`printf '%s\n' "$TOOLKIT" "$SCRATCH" "$PI_CODING_AGENT_DIR" "$PI_SESSION_ID"`). Then:

```bash
cd "$SCRATCH/fixture"
pi --offline --no-extensions --no-skills --no-mcp --no-context-files \
  -e "$TOOLKIT/packages/pi-cli/session-tracker/extensions/index.ts" \
  --session-id "$PI_SESSION_ID"
```

This explicitly loads only the worktree adapter, not personal resources; no model call is needed. In Pi enter `/tracker`, `/tracker full`, `/tracker status --view actionable`, `/tracker status --view attention`, and `/tracker guide`. Use arrows or Page Up/Down to scroll; Escape, Enter or `q` closes an overlay. The compact and full views show 01, 02 and 03; actionable includes 02; attention is empty; the footer counts one ready WorkItem. Read the guide and check the views twice without sending a model message.

From the setup shell, run `"$TRACKER" focus 03`, then `"$TRACKER" focus 01`. `"$TRACKER" show` now shows focus 01 and `returnTo` containing 03. Next run `"$TRACKER" work-item-update 02 '{"title":"Investigate reset (edited)"}'`. Reopen `/tracker` in Pi and verify the edit. Exit Pi, rerun the identical launch command and check `/tracker` and the footer: the same ID and edited title remain, without another init. `"$TRACKER" show` still shows focus 01 and `returnTo` containing 03. Now run `"$TRACKER" return` and `"$TRACKER" show`: focus returns to 03 and the trail is consumed. Return focus to 01 with `"$TRACKER" focus 01`. CLI `clear` is preview-only.

- [ ] Overlay, guide, counts, shared edit and resume are legible and consistent; no duplicate initialization or extension errors.
- [ ] The parked tangent remains separate from focus and does not block 02. Try the scroll/close controls and note any usability problems.

## Offline Lumiere viewer

In the scratch tmux session, identify its actual name with `tmux display-message -p '#S'` in the scratch Pi shell, and set `SCRATCH_SESSION` to that verified name in the setup shell. Do not guess or target a personal session. From the setup shell open two new windows using Sesh (see the `sesh` skill):

```bash
export SCRATCH_SESSION='<verified scratch session name>'
sesh window connect tracker-working-tree -b -t "$SCRATCH_SESSION" --new -p "$SCRATCH/fixture" -c "lumiere diff '$BASE..-' --agent-host none"
sesh window connect tracker-pinned -b -t "$SCRATCH_SESSION" --new -p "$SCRATCH/fixture" -c "lumiere diff '$BASE..$TIP' --agent-host none"
```

Select each new window and close its viewer with `q`. The working-tree range shows both markers; the pinned range shows only the pinned marker. This offline inspection is not an agent-attached review or approval.

- [ ] Working-tree and pinned content are distinguishable and viewer controls make the difference clear.

## Optional authenticated workflow

Only if Joseph wants to exercise live model behavior, start a **separately authenticated isolated** Pi environment by the host's normal supported process; do not copy personal config or provide credentials in this document. Load the toolkit and the advertised `session-tracker`, `orchestrate`, `select-model`, and `request-user-review` companion skills and Squire as appropriate. In the disposable fixture ask: “Track a password reset feature: investigate, implement, test and review. Remember to discuss passkeys later without switching focus.” Agree on scope before a small delegated change. Use the skills to open a real pinned Lumiere handoff, use the returned WorkItem ID in `/tracker open <id> review` and `/tracker open <id> worker` when available, and exchange actual feedback. Verify worker identity survives, the correct pane opens, fresh round identity is used, and stale/wrong-viewer results are refused. Working-tree feedback must not be recorded as pinned approval. Do not infer approval from closing a viewer. Record blockers rather than marking this passed if authentication or host support is unavailable.

- [ ] Live planning, tangent, worker navigation and feedback are usable; outcome and attention accurately reflect the actual handoff.

## Unsupported snapshots and cleanup

Never use personal state for this test. The following **synthetic** v1 fixture has the old empty-snapshot envelope and a matching init event; it is not personal data and tests refusal, not actual migration. It uses a separate scratch agent root. No other writers may use it.

```bash
export V1_AGENT="$SCRATCH/v1-agent"
export V1_ID=synthetic-v1
export V1_DIR="$V1_AGENT/session-tracker/$V1_ID"
umask 077
mkdir -p "$V1_DIR" "$SCRATCH/v1-before"
printf '%s\n' '{"revision":1,"snapshot":{"version":1,"focus":null,"returnTo":[],"threads":[],"patches":[]}}' > "$V1_DIR/snapshot.json"
printf '%s\n' '{"revision":1,"timestamp":"2026-01-01T00:00:00.000Z","type":"init"}' > "$V1_DIR/events.jsonl"
cp "$V1_DIR/snapshot.json" "$V1_DIR/events.jsonl" "$SCRATCH/v1-before/"
shasum -a 256 "$V1_DIR/snapshot.json" "$V1_DIR/events.jsonl"
PI_CODING_AGENT_DIR="$V1_AGENT" PI_SESSION_ID="$V1_ID" "$TRACKER" show
PI_CODING_AGENT_DIR="$V1_AGENT" PI_SESSION_ID="$V1_ID" "$TRACKER" thread-update 01 '{"title":"Not written"}'
PI_CODING_AGENT_DIR="$V1_AGENT" PI_SESSION_ID="$V1_ID" "$TRACKER" init
cmp "$SCRATCH/v1-before/snapshot.json" "$V1_DIR/snapshot.json"
cmp "$SCRATCH/v1-before/events.jsonl" "$V1_DIR/events.jsonl"
shasum -a 256 "$V1_DIR/snapshot.json" "$V1_DIR/events.jsonl"
```

Each tracker command should fail for unsupported v1; both `cmp` commands should succeed silently and hashes should match. When recovering real data, stop all writers, preserve the original, copy snapshot and history together with private modes to a separate root, never copy a live lock or edit the version, and inspect the inactive copy with its writer-compatible previous toolkit. Do not initialize over it.

- [ ] Rejection and recovery guidance are clear; both files remain unchanged.

Close Pi, viewers and scratch sessions first. In the original shell return to the worktree, verify `SCRATCH` is the printed `tracker-025.*` temporary path, then `cd "$TOOLKIT" && rm -rf -- "$SCRATCH"`. This removes only disposable fixture, package and agent data; it does not touch personal sessions or the worktree.
