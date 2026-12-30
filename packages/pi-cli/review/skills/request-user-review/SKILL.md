---
name: request-user-review
description: Open or refresh a local Lumiere review (working tree by default), answer Lumiere review comments (including @orchestrator and @both), or retrieve saved feedback. For an agent review of a branch or PR, use request-agent-review.
---

# Request a user review

**Companion skills:** Load each named skill from its Pi-advertised absolute `SKILL.md` location, not from this project or a sibling package. If a required companion is not advertised, ask the user to install or enable it and reload Pi; stop the dependent step rather than guessing a path. Resolve bundled references relative to the loaded skill directory.

**Incoming Lumiere review comments:** [Discuss the review](references/discussion.md) and stop. For a finished review, skip to [retrieving feedback](#when-the-user-says-the-review-is-done).

A review request does not authorize staging, committing, or merging. Leave the index and files untouched. Use Git, tmux, `sesh`, and `lumiere`.

## Optional tracker handoff

Only the primary orchestrator updates an already active tracker for a known work item; a standalone review does not initialize one. If ownership or the work item is uncertain, ask. Load the session-tracker skill for the available tools and CLI fallback. Record each work item separately.

**Working tree (default):** After verifying the Lumiere handoff below, use `work-item-update` to set `status` to `waiting` and `needsHuman` to `true`. Put the requested human action in `next` and the verified worktree, review range and round, window and pane identity, Lumiere target, checks and outcome as available in `next` or linked `references`. Never use `review-complete` for a working-tree review. After matching feedback to that round, update the work item with the actual outcome and next action; do not infer approval from silence or claim the tracker was updated if recording fails. If preparation is blocked, record the blocker and next action without claiming a review is open. Continue other permitted independent work.

**Pinned commits only:** Before a tracker mutation, discover the native tool schema and confirm it supports structured Lumiere reviews; if stale, ask the user to load a compatible version, then rediscover it; do not assume reload fixes it. Do not omit identity fields or silently fall back after a failed write. After verifying the handoff below, use `review-set` for each work item with `state: open`, absolute worktree, branch, full `base..tip` revision, checks, next action, window, and `lumiere: {target, windowId, paneId}`. These are the verified **viewer** IDs (`@N`, `%N`), not the attached agent pane. The target is `commit:<full-tip-sha>`. Capture the generated `handoffId` from the result or `show`; the operation sets the work item to waiting. Record additional attachment context in linked references. Record a fresh identity for each round.

After matching feedback to that round, use `review-complete` with the exact `handoffId`, revision and Lumiere object, actual evidenced outcome and next action. Silence, an empty result or a closed window is not approval. If preparation is blocked, use `review-set` with `state: blocked`, reason and next action, and `humanAction` only when needed; do not claim a review is open. Report any recording failure and continue other permitted independent work.

## Prepare the handoff

1. Confirm the slice, absolute worktree, branch, and scope. For uncommitted changes alone, resolve `HEAD` to its full SHA as the base. For a batch including commits, use the full SHA immediately before its first commit. On follow-ups keep the original base, including when moving from a pinned review to uncommitted fixes. Recover it from the handoff or ask; don't guess from the latest commit.
2. Load the `sesh` skill. Confirm that `sesh` and `lumiere` are available and identify the tmux session where the conversation is running. If `TMUX_PANE` names the chat pane, use `tmux display-message -p -t "$TMUX_PANE" '#S'`. For delegated work, the orchestrator opens the review in the original chat session, not the worker’s companion session. If you can't establish the destination, ask rather than picking or creating a session. For each slice, reuse its established `review-<slice-name>` window name; for a new slice include its number when known (e.g. `review-03-decoder`). Keep the name across rounds even if the window was closed. If one fix covers multiple slices and the destination is unclear, ask which existing review should receive it rather than inventing a follow-up window.
3. Choose the range:
   - **Working tree (default):** `<base-sha>..-` shows the net changes through the current files, including staged, unstaged and non-ignored untracked files. `HEAD` as the endpoint would omit uncommitted edits. Check `git diff <base-sha>` and `git status --short --untracked-files=all`. If unrelated changes would be included or the scope is unclear, stop and ask. Never stage new files just to display them.
   - **Already committed or explicitly pinned:** use `<base-sha>..<tip-sha>` with full SHAs. Verify the commits and diff; if intended edits aren't committed, ask before excluding them or making a commit. Reopen an existing pinned round with its recorded range.
4. Check the intended diff and report the checks run. Record the worktree, branch, base, current HEAD, range and round. For a working tree, note the changed files and capture a content fingerprint (e.g. hash `git diff --binary <base-sha>` plus the paths and content hashes of untracked files). Recheck before acting on approval. A changed diff needs a fresh review, not an intermediate commit.

## Review identity

Lumiere stores working-tree comments under `branch:<branch-name>` and pinned comments under `commit:<full-tip-sha>`. Neither key identifies the base or round. For a detached working tree, verify the target or ask rather than assuming a branch.

Before launching a new viewer, collect any previous round’s feedback after it closes. Use the [feedback commands](#when-the-user-says-the-review-is-done) to establish a baseline. Record existing thread IDs and sent comment counts on that target, even on a first review. Keep this baseline when reusing the same round; a failed lookup is not an empty baseline.

## Choose the attached agent

Default to the **implementing worker**, not the last reviewer or most recent Pi session. For a standalone change, target the verified Pi chat pane. Confirm the user wants live delivery before targeting a different session than the one that implemented the change. For a delegated slice:

1. Use the recorded implementing delegation ID with `delegation_status({ id })`. Verify the worktree, session ID and current window ID. A completed task can still have a live worker. Match the full worker ID and cwd in `session_mail_list`; note the orchestrator's own full ID there too.
2. Inspect that window with `tmux list-panes -t "<window-id>" -F '#{pane_id} #{pane_current_path} #{pane_current_command}'`. Verify a unique live Pi pane in the slice worktree, not a shell. Use its literal `%N` ID, not the window ID, name or the review viewer's pane.
3. Before launch, confirm the worker's pane, `PI_DELEGATE_PARENT` and access to `lumiere_reply` and Session Mail via `session_mail_ask`. Verify the returned pane and parent against the handoff.

Once the range and round are verified, send the worker the worktree, range, target, round and any working-tree fingerprint, participants' full Pi IDs and the absolute path to [discussion instructions](references/discussion.md) via `session_mail_ask`. Ask it to read them and confirm readiness. Wait for the matching answer and recheck the target before opening. Combine verification and briefing when the commit already exists. Refresh this context each round.

If the worker is unavailable, ownership is ambiguous or the selected pane can't be verified, ask whether to resume the worker, target the verified orchestrator, or use offline review. Never auto-select a different agent. For an explicitly offline handoff only, substitute `--agent-host none` for **both** agent options below.

## Open or refresh the review window

Use the full selected diff from the slice worktree. Replace `%N` below with the verified agent pane ID before invoking sesh. Never use a Lumiere file filter (`-f` / `--file`) to set the directory.

Look up the exact name with `sesh window list -t "<chat-session>" -j`. For an existing window, verify the recorded tmux window/pane IDs when available, worktree, and foreground process. If ownership is unclear or there are duplicate names, stop and ask.

- **Window missing:** Launch Lumiere as the background window’s only command so the window closes when Lumiere exits:

  ```bash
  sesh window connect "<review-name>" --new -b -t "<chat-session>" \
    -p "/absolute/path/to/slice-worktree" \
    -c 'lumiere diff "<range>" --agent-host tmux --agent-target %N'
  ```

- **Same review running:** Verify the range, worktree and current attachment. Launch arguments alone don't prove who's attached. The reviewer may have switched agents with `A`; preserve their selection, don't retarget silently. Keep it only if the content is unchanged; identical working-tree arguments can show stale content. Otherwise follow the old-review steps. Don't start a second instance.
- **Old review running:** Ask the reviewer to send any queued comments and exit. After exit, repeat the exact-name lookup. If the window closed, follow **Window missing** with the same name; otherwise reverify it before reuse. Don't type into a live viewer, force-quit, or kill the window.
- **Verified idle shell:** Reuse the window without `--new`. On reuse `sesh -c` types into the foreground process and `-p` doesn't change directories. Check the prompt first and shell-quote the actual path:

  ```bash
  sesh window connect "<review-name>" -b -t "<chat-session>" \
    -c 'cd -- "/absolute/path/to/slice-worktree" && lumiere diff "<range>" --agent-host tmux --agent-target %N'
  ```

Keep `-b` so focus stays on the chat. Verify the returned `session:index`, exact name, pane, working directory, live viewer, and full range in its process arguments. For a new live launch, confirm the exact `--agent-target` and check the viewer shows an attached Pi agent, not “no agent”. For offline launches, verify `--agent-host none` instead. If verification fails after a brief retry, report the failure rather than announcing readiness.

Record the initial attachment (worker delegation ID if applicable, Pi session ID and agent pane, or offline). Add the verified window name, window/pane IDs, index and Lumiere target to the round record. On follow-ups, [respond in the original threads](references/follow-up-comments.md) before notifying the reviewer.

Tell the reviewer the window name and index, range, whether it includes uncommitted changes, dependency order, and any checks not passed or not run. Identify the attached agent and explain:

- `i` then `Enter` sends to the attached agent. Start a question with `@orchestrator` or `@both` for [consultation](references/discussion.md) without switching when both participants are available.
- `A` → `1` (Live) → select → `Enter` switches agents. Send queued comments before switching: `s` sends the whole queue to the current agent. Discovery is directory-scoped; the other pane may not appear across worktrees. Use mentions instead, or send queued feedback and exit so the orchestrator can reopen the same verified range targeting the other verified pane. Never start a second viewer to switch.
- Offline only: `Enter` queues comments and `s` asks for confirmation to export the queue to stdout and exit.

Ask them to tell you when they're done. They don't need to paste the output.

## When the user says the review is done

Retrieve feedback without writing replies or changing Lumiere review state. If a tracker handoff is open, record a matched review outcome in the tracker when the outcome is known; do not infer approval from silence. Use the recorded worktree, target and baseline for that round. Window numbers can change; confirm the handoff before using one.

```bash
lumiere review list --repo "<absolute-slice-worktree>" --json
lumiere thread list --repo "<absolute-slice-worktree>" --all --json
lumiere thread show "<thread-id>" --repo "<absolute-slice-worktree>" --json
```

Use `--all` because the default branch lookup can miss pinned commits. Match review `target` and thread `review_target` to the recorded target in the intended repository. Inspect new threads and new sent comments on existing threads by ID against the baseline. Worktrees share review storage; if attribution is unclear, ask which comments belong to this round. Don't guess by recency.

Summarize new reviewer feedback separately from agent replies, resolved discussions, and outdated anchors. For a clear reusable human correction in an existing tracked session, the primary follows the session-tracker skill’s guidance capture with review-thread provenance; a worker reports it to the primary, never writes the parent tracker. The CLI shows sent comments only. Distinguish an empty result from a failed lookup or missing review. If expected feedback is absent, check the round and ask whether the reviewer sent the queue. Never clear review state. Review completion or silence does not authorize a commit. After explicit approval and commit authorization, verify the reviewed content is unchanged and commit only the approved changes using repository conventions. Never infer merge approval.
