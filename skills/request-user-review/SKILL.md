---
name: request-user-review
description: Open or refresh a slice's local Lumiere review for the user, or retrieve saved feedback when they finish. For an agent review of a branch or PR, use request-agent-review.
---

# Request a user review

This is a local handoff for human review, not approval to merge. It requires Git, tmux, `sesh`, and `lumiere`.

## Optional tracker handoff

Only the primary orchestrator updates an already active tracker for a known patch; a standalone review does not initialize one. If ownership or the patch is uncertain, ask. Load the [session-tracker skill](../../packages/session-tracker/skills/session-tracker/SKILL.md) for the available tools and CLI fallback. Record each patch separately.

After verifying the Lumiere handoff below, use `patch-update` to set `status` to `waiting` and `needsHuman` to `true`. Put the requested human action in `next` and the verified worktree, full base..tip range, window and pane identity, Lumiere target, checks and outcome as available in `next` or linked `references`. Record a fresh revision identity for each round; never invent a Tuicr path or use `review-complete` for Lumiere. After matching feedback to that round, update the patch with the actual outcome and next action; do not infer approval from silence or claim the tracker was updated if recording fails. If preparation is blocked, record the blocker and next action without claiming a review is open. Continue other permitted independent work.

## Prepare the handoff

1. Identify the slice, absolute worktree path, checked-out slice branch, target feature branch, and intended changes. Leave the feature branch untouched. If the worktree, scope, or permission to commit is unclear, ask before staging.
2. Load the `sesh` skill. Before staging, confirm that `sesh` and `lumiere` are available and identify the tmux session where the conversation is running. If `TMUX_PANE` names the chat pane, use `tmux display-message -p -t "$TMUX_PANE" '#S'`. For delegated work, the orchestrator opens the review in the original chat session, not the worker’s companion session. If you can't establish the destination, ask rather than picking or creating a session. For each slice, reuse its established `review-<slice-name>` window name; for a new slice include its number when known (e.g. `review-03-decoder`). Keep the name across rounds even if the window was closed. If one fix covers multiple slices and the destination is unclear, ask which existing review should receive it rather than inventing a follow-up window.
3. If there isn't already a commit for this handoff, run required pre-commit checks in the slice worktree. Stage only the intended changes and inspect the staged diff. If unrelated changes are staged, stop and ask. Make one review commit under repository conventions; use its body to explain the slice's purpose and how this change moves it forward. Verify the intended changes and record the full SHA. Stop on a failed required check, commit, or verification.
4. Pin the range to `<original-base-sha>..<current-tip-sha>`. The base is the commit immediately before the first commit of the slice or batch; for an initial single-commit review, use that commit's parent. On follow-ups, keep the original base and advance only the tip to the latest review commit, so the reviewer sees the entire updated slice or batch, not just the latest fix. Recover a missing base from the verified original handoff or ask; don't use the latest commit's parent as a substitute. Verify that the range includes all intended commits and no unrelated ones. Reopening a prior round for reference is different: use its recorded range without creating another commit.

## Open or refresh the review window

Run exactly `lumiere diff "<range>" --agent-host none` from the slice worktree. This shows the entire pinned diff without automatically forwarding comments to another agent. Set the directory with `sesh -p` or `cd`, never a Lumiere file filter (`-f` / `--file`).

Look up the exact name with `sesh window list -t "<chat-session>" -j`. For an existing window, verify the recorded tmux window/pane IDs when available, worktree, and foreground process. If ownership is unclear or there are duplicate names, stop and ask.

- **Window missing:** Create it in the background and leave an interactive shell after Lumiere exits, including on error:

  ```bash
  sesh window connect "<review-name>" --new -b -t "<chat-session>" \
    -p "/absolute/path/to/slice-worktree" \
    -c 'lumiere diff "<range>" --agent-host none; exec "$SHELL" -il'
  ```

- **Same review running:** Verify the exact launch arguments and worktree, then keep it. Don't start a second instance.
- **Old review running:** Ask the reviewer to send any queued comments and exit. Wait for a verified idle shell. Don't type into a live viewer, force-quit, or kill the window.
- **Verified idle shell:** Reuse the window without `--new`. On reuse `sesh -c` types into the foreground process and `-p` doesn't change directories. Check the prompt first and shell-quote the actual path:

  ```bash
  sesh window connect "<review-name>" -b -t "<chat-session>" \
    -c 'cd -- "/absolute/path/to/slice-worktree" && lumiere diff "<range>" --agent-host none'
  ```

Keep `-b` so focus stays on the chat. Verify the returned `session:index`, exact name, pane, working directory, live viewer, and full range in its process arguments. If verification fails after a brief retry, report the failure rather than announcing readiness.

Record the slice, worktree, window name, window/pane IDs, index, original base SHA, current tip SHA, exact range, and Lumiere target `commit:<full-tip-sha>`. Lumiere keys pinned Git reviews by tip, not base; a stored review alone can't prove the range. On follow-ups, [respond in the original threads](references/follow-up-comments.md) before notifying the reviewer.

Tell the reviewer the window name and index, commits, dependency order, and any checks not passed or not run. Explain that with no agent attached, `Enter` queues comments and `s` asks for confirmation to export the queue to stdout and exit. Ask them to tell you when they're done. They don't need to paste the output.

## When the user says the review is done

Retrieve feedback without writing replies or changing review state. Use the recorded worktree and tip for that round. Window numbers can change; confirm the handoff before using one.

```bash
lumiere review list --repo "<absolute-slice-worktree>" --json
lumiere thread list --repo "<absolute-slice-worktree>" --all --json
lumiere thread show "<thread-id>" --repo "<absolute-slice-worktree>" --json
```

Use `--all` because the default branch lookup can miss pinned commits. Match review `target` and thread `review_target` to `commit:<full-tip-sha>` in the intended repository. Inspect matching threads by ID. Worktrees share review storage; if multiple ranges share a tip and attribution is unclear, ask which threads belong to this round. Don't guess by recency.

Summarize new reviewer feedback separately from agent replies, resolved discussions, and outdated anchors. The CLI shows sent comments only. Distinguish an empty result from a failed lookup or missing review. If expected feedback is absent, check the round and ask whether the reviewer sent the queue. Never clear review state. Review completion or silence does not approve a merge.
