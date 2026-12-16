---
name: request-user-review
description: Open or refresh a slice's local Tuicr review for the user, or retrieve saved feedback when they finish. For an agent review of a branch or PR, use request-agent-review.
---

# Request a user review

This is a local handoff for human review, not approval to merge. It requires Git, tmux, `sesh`, and `tuicr`.

## Prepare the handoff

1. Identify the slice, absolute worktree path, checked-out slice branch, target feature branch, and intended changes. Leave the feature branch untouched. If the worktree, scope, or permission to commit is unclear, ask before staging.
2. Load the `sesh` skill. Before staging, confirm that `sesh` and `tuicr` are available and identify the tmux session where the conversation is running. If `TMUX_PANE` names the chat pane, use `tmux display-message -p -t "$TMUX_PANE" '#S'`. If you can't establish the destination, ask rather than picking or creating a session. For each slice, reuse its established `review-<slice-name>` window name; for a new slice include its number when known (e.g. `review-03-decoder`). Keep the name across rounds even if the window was closed. If one fix covers multiple slices and the destination is unclear, ask which existing review should receive it rather than inventing a follow-up window.
3. If there isn't already a commit for this handoff, run required pre-commit checks in the slice worktree. Stage only the intended changes and inspect the staged diff. If unrelated changes are staged, stop and ask. Make one review commit under repository conventions; use its body to explain the slice's purpose and how this change moves it forward. Verify the intended changes and record the full SHA. Stop on a failed required check, commit, or verification.
4. Pin the range to `<original-base-sha>..<current-tip-sha>`. The base is the commit immediately before the first commit of the slice or batch; for an initial single-commit review, use that commit's parent. On follow-ups, keep the original base and advance only the tip to the latest review commit, so the reviewer sees the entire updated slice or batch, not just the latest fix. Recover a missing base from the verified original handoff or ask; don't use the latest commit's parent as a substitute. Verify that the range includes all intended commits and no unrelated ones. Reopening a prior round for reference is different: use its recorded range without creating another commit.

## Open or refresh the review window

Look up the exact name with `sesh window list -t "<chat-session>" -j`. For an existing window, verify the recorded tmux window/pane IDs when available, the worktree, and the foreground process. For a running Tuicr, check its target in that pane or its process arguments; the process name alone doesn't identify the range. If ownership is unclear or there are duplicate names, stop and ask; don't launch by name into an ambiguous target.

- **Window missing:** Create it with the same name. Leave an interactive shell after Tuicr exits, including on error:

  ```bash
  sesh window connect "<review-name>" --new -b -t "<chat-session>" \
    -p "/absolute/path/to/slice-worktree" \
    -c 'tuicr -r "<range>"; exec "$SHELL" -il'
  ```

- **Same review already running:** Verify the intended range in that pane and keep it. Don't start a second instance.
- **Old review still running:** Save and quit Tuicr in the verified review pane (`:w`, then `:q`); confirm it returned to the shell before relaunching. Only send these TUI commands if you can verify Tuicr is idle in its normal review screen. If the reviewer is editing, the TUI doesn't exit cleanly, or you can't verify the state, ask them to save and quit. Don't force-quit, kill the window, or type a shell command into Tuicr.
- **Verified idle shell:** Reuse the existing window without `--new`. Quote the actual worktree path for the target shell and explicitly change directories; `-p` only sets the start directory when creating a window. On reuse `sesh -c` types the command into the foreground process, so don't run it until you've checked the prompt.

  ```bash
  sesh window connect "<review-name>" -b -t "<chat-session>" \
    -c 'cd -- "/absolute/path/to/slice-worktree" && tuicr -r "<range>"'
  ```

Keep `-b` so focus stays on the chat. Capture the returned `session:index` and verify the exact name, index, and pane running Tuicr. Confirm a unique active local session in `tuicr review list --repo "<absolute-slice-worktree>"`: check its JSON for the worktree and exact set of full SHAs in `commit_range`. If present, `revision_spec` should match the launched range; it can't override conflicting commits. If the pane or saved session can't be confirmed after a brief retry, report what failed, not that the review is ready.

Record the slice, worktree, name, window/pane IDs, index, original base SHA, current tip SHA, exact range, and review JSON path in the handoff. For a follow-up, [carry forward the feedback and responses](references/follow-up-comments.md) before notifying the reviewer. Tell them the window name and index, which commit(s) they're seeing, review order for any dependencies, and any checks not passed or not run. Merge only with explicit user approval.

## When the user says the review is done

Use the recorded path from the handoff for that round. Use a window number only if you can map it to the intended handoff; numbers can change, and a single worktree can host multiple slices. Otherwise find the local session with `tuicr review list --repo "<absolute-slice-worktree>"` (or `--all` if the checkout is gone). Skip missing files. Match `repo_path` and the recorded `commit_range` in the JSON, not recency, a familiar slug, or `active` alone. If missing or ambiguous, report it and ask which slice or round to use.

```bash
tuicr review comments --session "<absolute-session-json-path>"
```

Distinguish new reviewer feedback from earlier agent annotations, and distinguish an empty comment list from a failed lookup. Tuicr can remove empty sessions on exit. If expected feedback is missing, check whether the reviewer saved it (`:w` or `:wq`; `:clipq` copies without saving). Retrieve and summarize feedback without asking the reviewer to paste it. Review completion or silence does not approve a merge.
