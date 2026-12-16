---
name: request-user-review
description: Prepare a slice commit for human review in Tuicr or retrieve feedback from a completed Tuicr review. For an agent to review a branch or PR, use request-agent-review.
---

# Request a user review

This is a handoff for human review, not approval to merge. It requires Git, tmux, `sesh`, and `tuicr`.

## Request a review

1. Identify the slice name, absolute worktree path, slice branch, target feature branch, and intended changes. Verify the slice branch is checked out in that worktree. Leave the feature branch untouched. If the worktree, scope, or permission to commit is unclear, ask before staging.
2. Run the repository’s required pre-commit checks in the slice worktree. Stage only the intended changes and inspect the staged diff. If unrelated changes are already staged, stop and ask rather than unstaging or committing them. Create one review commit following repository conventions. Use the commit body to reorient a reviewer returning to the work: in two or three sentences, explain the problem this worktree solves and how this slice moves it forward. Leave implementation details to the diff and follow-up questions. Verify its contents against the intended slice and record the full SHA. If a required check, commit, or verification fails, stop and report it.
3. Load the `sesh` skill if it is not already in context. Identify the tmux session where the conversation is running. If `TMUX_PANE` names the chat pane, get its session with `tmux display-message -p -t "$TMUX_PANE" '#S'`. If the target cannot be determined reliably, ask rather than choosing or creating another session. Open a fresh background window in that session, starting in the slice worktree and showing only the review commit:

   ```bash
   sesh window connect "review-<slice-name>" --new -b \
     -t "<current-tmux-session>" \
     -p "/absolute/path/to/slice-worktree" \
     -c 'tuicr -r "<sha>^..<sha>"; exec "$SHELL" -il'
   ```

   Substitute the actual values. `--new` ensures a fresh window, `-b` keeps focus on the chat, and the range excludes earlier commits. Keep the semicolon and `exec "$SHELL" -il`: after Tuicr exits (even on error), leave an interactive login shell in the worktree for the reviewer. Capture the returned `session:index` and verify that index and window name with `sesh window list -t "<current-tmux-session>"`. Verify by index, not name alone: `--new` can create duplicate names. If launching or verification fails, report the failure rather than claiming the review is open.
4. While the window is open, run `tuicr review list --repo "<absolute-slice-worktree>"`. Look for an active local session matching the review commit (see below). If uniquely identified, record its JSON `path` alongside the SHA in the handoff context so you can retrieve feedback later. If no matching session appears after a brief retry, report the window as open but the review as unconfirmed. A persistent shell alone does not prove Tuicr started.
5. Tell the user the window name and index, commit SHA, and any checks that have not passed, including checks not run. If this commit depends on another review commit, give the review order. Stop here. Merge into the feature branch only with explicit user approval.

## When the user says the review is done

Retrieve the saved feedback without asking the reviewer to paste it. Reuse the recorded JSON path if it still matches the handoff. Otherwise, find it from any directory:

```bash
tuicr review list --repo "<absolute-slice-worktree>"
```

- Use entries with `kind: local`. If the worktree is gone, use `tuicr review list --all` and narrow to the original checkout. Skip missing files.
- Check the JSON at the listed `path`: match `repo_path` and the single reviewed SHA in `commit_range`. Tuicr 0.31 can also store the exact `-r` expression as `revision_spec` (`<sha>^..<sha>`). Use it to distinguish candidates, not to override a conflicting commit range. Neither recency nor `active` alone identifies a review.
- If the match is missing or ambiguous, report that and ask which slice or session to use. Tuicr can remove empty sessions on exit; `:clipq` copies without saving.

Read the matching session by path, even if its slug is ambiguous:

```bash
tuicr review comments --session "<absolute-session-json-path>"
```

Report an empty comment list separately from a failed lookup. A completed review, even one with no comments, is not permission to merge.
