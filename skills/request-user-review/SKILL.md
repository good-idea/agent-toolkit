---
name: request-user-review
description: Open or refresh a local Lumiere review for the user (working tree by default), or retrieve saved feedback. For an agent review of a branch or PR, use request-agent-review.
---

# Request a user review

A review request does not authorize staging, committing, or merging. Leave the index and files untouched. Use Git, tmux, `sesh`, and `lumiere`.

## Optional tracker handoff

Only the primary orchestrator updates an already active tracker for a known patch; a standalone review does not initialize one. If ownership or the patch is uncertain, ask. Load the [session-tracker skill](../../packages/session-tracker/skills/session-tracker/SKILL.md) for the available tools and CLI fallback. Record each patch separately.

After verifying the Lumiere handoff below, use `patch-update` to set `status` to `waiting` and `needsHuman` to `true`. Put the requested human action in `next` and the verified worktree, review range and round, window and pane identity, Lumiere target, checks and outcome as available in `next` or linked `references`. Never invent a Tuicr path or use `review-complete` for Lumiere. After matching feedback to that round, update the patch with the actual outcome and next action; do not infer approval from silence or claim the tracker was updated if recording fails. If preparation is blocked, record the blocker and next action without claiming a review is open. Continue other permitted independent work.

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

## Open or refresh the review window

Run exactly `lumiere diff "<range>" --agent-host none` from the slice worktree. This shows the entire selected diff without automatically forwarding comments to another agent. Set the directory with `sesh -p` or `cd`, never a Lumiere file filter (`-f` / `--file`).

Look up the exact name with `sesh window list -t "<chat-session>" -j`. For an existing window, verify the recorded tmux window/pane IDs when available, worktree, and foreground process. If ownership is unclear or there are duplicate names, stop and ask.

- **Window missing:** Create it in the background and leave an interactive shell after Lumiere exits, including on error:

  ```bash
  sesh window connect "<review-name>" --new -b -t "<chat-session>" \
    -p "/absolute/path/to/slice-worktree" \
    -c 'lumiere diff "<range>" --agent-host none; exec "$SHELL" -il'
  ```

- **Same review running:** Verify the exact launch arguments and worktree. Keep it only if the reviewed content is unchanged; identical working-tree arguments can show stale content. Otherwise follow the old-review steps. Don't start a second instance.
- **Old review running:** Ask the reviewer to send any queued comments and exit. Wait for a verified idle shell. Don't type into a live viewer, force-quit, or kill the window.
- **Verified idle shell:** Reuse the window without `--new`. On reuse `sesh -c` types into the foreground process and `-p` doesn't change directories. Check the prompt first and shell-quote the actual path:

  ```bash
  sesh window connect "<review-name>" -b -t "<chat-session>" \
    -c 'cd -- "/absolute/path/to/slice-worktree" && lumiere diff "<range>" --agent-host none'
  ```

Keep `-b` so focus stays on the chat. Verify the returned `session:index`, exact name, pane, working directory, live viewer, and full range in its process arguments. If verification fails after a brief retry, report the failure rather than announcing readiness.

Add the verified window name, window/pane IDs, index and Lumiere target to the round record. On follow-ups, [respond in the original threads](references/follow-up-comments.md) before notifying the reviewer.

Tell the reviewer the window name and index, range, whether it includes uncommitted changes, dependency order, and any checks not passed or not run. Explain that with no agent attached, `Enter` queues comments and `s` asks for confirmation to export the queue to stdout and exit. Ask them to tell you when they're done. They don't need to paste the output.

## When the user says the review is done

Retrieve feedback without writing replies or changing review state. Use the recorded worktree, target and baseline for that round. Window numbers can change; confirm the handoff before using one.

```bash
lumiere review list --repo "<absolute-slice-worktree>" --json
lumiere thread list --repo "<absolute-slice-worktree>" --all --json
lumiere thread show "<thread-id>" --repo "<absolute-slice-worktree>" --json
```

Use `--all` because the default branch lookup can miss pinned commits. Match review `target` and thread `review_target` to the recorded target in the intended repository. Inspect new threads and new sent comments on existing threads by ID against the baseline. Worktrees share review storage; if attribution is unclear, ask which comments belong to this round. Don't guess by recency.

Summarize new reviewer feedback separately from agent replies, resolved discussions, and outdated anchors. The CLI shows sent comments only. Distinguish an empty result from a failed lookup or missing review. If expected feedback is absent, check the round and ask whether the reviewer sent the queue. Never clear review state. Review completion or silence does not authorize a commit. After explicit approval and commit authorization, verify the reviewed content is unchanged and commit only the approved changes using repository conventions. Never infer merge approval.
