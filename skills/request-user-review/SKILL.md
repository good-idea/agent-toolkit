---
name: request-user-review
description: Open or refresh a local Lumiere review, answer Lumiere review comments (including @orchestrator and @both), or retrieve saved feedback. For an agent review of a branch or PR, use request-agent-review.
---

# Request a user review

**Incoming Lumiere review comments:** [Discuss the review](references/discussion.md) and stop. For a finished review, skip to [retrieving feedback](#when-the-user-says-the-review-is-done).

This is a local handoff for human review, not approval to merge. It requires Git, tmux, `sesh`, and `lumiere`.

## Optional tracker handoff

Only the primary orchestrator updates an already active tracker for a known patch; a standalone review does not initialize one. If ownership or the patch is uncertain, ask. Load the [session-tracker skill](../../packages/session-tracker/skills/session-tracker/SKILL.md) for the available tools and CLI fallback. Record each patch separately.

Before a tracker mutation, discover the native tool schema and confirm it supports structured Lumiere reviews; if stale, ask the user to load a compatible version, then rediscover it; do not assume reload fixes it. Do not omit identity fields or silently fall back after a failed write. After verifying the handoff below, use `review-set` for each patch with `state: open`, absolute worktree, branch, full `base..tip` revision, checks, next action, window, and `lumiere: {target, windowId, paneId}`. These are the verified **viewer** IDs (`@N`, `%N`), not the attached agent pane. The target is `commit:<full-tip-sha>`. Capture the generated `handoffId` from the result or `show`; the operation sets the patch to waiting. Record additional attachment context in linked references. Record a fresh identity for each round.

After matching feedback to that round, use `review-complete` with the exact `handoffId`, revision and Lumiere object, actual evidenced outcome and next action. Silence, an empty result or a closed window is not approval. If preparation is blocked, use `review-set` with `state: blocked`, reason and next action, and `humanAction` only when needed; do not claim a review is open. Legacy Tuicr handoffs use their matching `tuicrPath` instead of the Lumiere object. Report any recording failure and continue other permitted independent work.

## Prepare the handoff

1. Identify the slice, absolute worktree path, checked-out slice branch, target feature branch, and intended changes. Leave the feature branch untouched. If the worktree, scope, or permission to commit is unclear, ask before staging.
2. Load the `sesh` skill. Before staging, confirm that `sesh` and `lumiere` are available and identify the tmux session where the conversation is running. If `TMUX_PANE` names the chat pane, use `tmux display-message -p -t "$TMUX_PANE" '#S'`. For delegated work, the orchestrator opens the review in the original chat session, not the worker’s companion session. If you can't establish the destination, ask rather than picking or creating a session. For each slice, reuse its established `review-<slice-name>` window name; for a new slice include its number when known (e.g. `review-03-decoder`). Keep the name across rounds even if the window was closed. If one fix covers multiple slices and the destination is unclear, ask which existing review should receive it rather than inventing a follow-up window.
3. [Verify the reply destination](#choose-the-attached-agent) before staging. Complete the worker briefing after pinning the range.
4. If there isn't already a commit for this handoff, run required pre-commit checks in the slice worktree. Stage only the intended changes and inspect the staged diff. If unrelated changes are staged, stop and ask. Make one review commit under repository conventions; use its body to explain the slice's purpose and how this change moves it forward. Verify the intended changes and record the full SHA. Stop on a failed required check, commit, or verification.
5. Pin the range to `<original-base-sha>..<current-tip-sha>`. The base is the commit immediately before the first commit of the slice or batch; for an initial single-commit review, use that commit's parent. On follow-ups, keep the original base and advance only the tip to the latest review commit, so the reviewer sees the entire updated slice or batch, not just the latest fix. Recover a missing base from the verified original handoff or ask; don't use the latest commit's parent as a substitute. Verify that the range includes all intended commits and no unrelated ones. Reopening a prior round for reference is different: use its recorded range without creating another commit.

## Choose the attached agent

Default to the **implementing worker**, not the last reviewer or most recent Pi session. For a standalone change, target the verified Pi chat pane. Confirm the user wants live delivery before targeting a different session than the one that implemented the change. For a delegated slice:

1. Use the recorded implementing delegation ID with `delegation_status({ id })`. Verify the worktree, session ID and current window ID. A completed task can still have a live worker. Match the full worker ID and cwd in `session_mail_list`; note the orchestrator's own full ID there too.
2. Inspect that window with `tmux list-panes -t "<window-id>" -F '#{pane_id} #{pane_current_path} #{pane_current_command}'`. Verify a unique live Pi pane in the slice worktree, not a shell. Use its literal `%N` ID, not the window ID, name or the review viewer's pane.
3. Before staging, confirm the worker's pane, `PI_DELEGATE_PARENT` and access to `lumiere_reply` and Session Mail via `session_mail_ask`. Verify the returned pane and parent against the handoff.

Once the range is pinned, send the worker the worktree, range, participants' full Pi IDs and the absolute path to [discussion instructions](references/discussion.md) via `session_mail_ask`. Ask it to read them and confirm readiness. Wait for the matching answer and recheck the target before opening. Combine verification and briefing when the commit already exists. Refresh this context each round.

If the worker is unavailable, ownership is ambiguous or the selected pane can't be verified, ask whether to resume the worker, target the verified orchestrator, or use offline review. Never auto-select a different agent. For an explicitly offline handoff only, substitute `--agent-host none` for **both** agent options below.

## Open or refresh the review window

Use the full pinned diff from the slice worktree. Replace `%N` below with the verified agent pane ID before invoking sesh. Never use a Lumiere file filter (`-f` / `--file`) to set the directory.

Look up the exact name with `sesh window list -t "<chat-session>" -j`. For an existing window, verify the recorded tmux window/pane IDs when available, worktree, and foreground process. If ownership is unclear or there are duplicate names, stop and ask.

- **Window missing:** Create it in the background and leave an interactive shell after Lumiere exits, including on error:

  ```bash
  sesh window connect "<review-name>" --new -b -t "<chat-session>" \
    -p "/absolute/path/to/slice-worktree" \
    -c 'lumiere diff "<range>" --agent-host tmux --agent-target %N; exec "$SHELL" -il'
  ```

- **Same review running:** Verify the range, worktree and current attachment. Launch arguments alone don't prove who's attached. The reviewer may have switched agents with `A`; preserve their selection, don't retarget silently. Don't start a second instance.
- **Old review running:** Ask the reviewer to send any queued comments and exit. Wait for a verified idle shell. Don't type into a live viewer, force-quit, or kill the window.
- **Verified idle shell:** Reuse the window without `--new`. On reuse `sesh -c` types into the foreground process and `-p` doesn't change directories. Check the prompt first and shell-quote the actual path:

  ```bash
  sesh window connect "<review-name>" -b -t "<chat-session>" \
    -c 'cd -- "/absolute/path/to/slice-worktree" && lumiere diff "<range>" --agent-host tmux --agent-target %N'
  ```

Keep `-b` so focus stays on the chat. Verify the returned `session:index`, exact name, pane, working directory, live viewer, and full range in its process arguments. For a new live launch, confirm the exact `--agent-target` and check the viewer shows an attached Pi agent, not “no agent”. For offline launches, verify `--agent-host none` instead. If verification fails after a brief retry, report the failure rather than announcing readiness.

Record the initial attachment (worker delegation ID if applicable, Pi session ID and agent pane, or offline), slice, worktree, window name, window/pane IDs, index, original base SHA, current tip SHA, exact range, and Lumiere target `commit:<full-tip-sha>`. Lumiere keys pinned Git reviews by tip, not base; a stored review alone can't prove the range. On follow-ups, [respond in the original threads](references/follow-up-comments.md) before notifying the reviewer.

Tell the reviewer the window name and index, commits, dependency order, and any checks not passed or not run. Identify the attached agent and explain:

- `i` then `Enter` sends to the attached agent. Start a question with `@orchestrator` or `@both` for [consultation](references/discussion.md) without switching when both participants are available.
- `A` → `1` (Live) → select → `Enter` switches agents. Send queued comments before switching: `s` sends the whole queue to the current agent. Discovery is directory-scoped; the other pane may not appear across worktrees. Use mentions instead, or send queued feedback and exit so the orchestrator can reopen the same pinned range targeting the other verified pane. Never start a second viewer to switch.
- Offline only: `Enter` queues comments and `s` asks for confirmation to export the queue to stdout and exit.

Ask them to tell you when they're done. They don't need to paste the output.

## When the user says the review is done

Retrieve feedback without writing replies or changing Lumiere review state. If a tracker handoff is open, record a matched review outcome in the tracker when the outcome is known; do not infer approval from silence. Use the recorded worktree and tip for that round. Window numbers can change; confirm the handoff before using one.

```bash
lumiere review list --repo "<absolute-slice-worktree>" --json
lumiere thread list --repo "<absolute-slice-worktree>" --all --json
lumiere thread show "<thread-id>" --repo "<absolute-slice-worktree>" --json
```

Use `--all` because the default branch lookup can miss pinned commits. Match review `target` and thread `review_target` to `commit:<full-tip-sha>` in the intended repository. Inspect matching threads by ID. Worktrees share review storage; if multiple ranges share a tip and attribution is unclear, ask which threads belong to this round. Don't guess by recency.

Summarize new reviewer feedback separately from agent replies, resolved discussions, and outdated anchors. The CLI shows sent comments only. Distinguish an empty result from a failed lookup or missing review. If expected feedback is absent, check the round and ask whether the reviewer sent the queue. Never clear review state. Review completion or silence does not approve a merge.
