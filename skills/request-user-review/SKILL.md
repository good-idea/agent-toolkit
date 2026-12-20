---
name: request-user-review
description: Prepare a slice commit for human review in Tuicr or retrieve feedback from a completed Tuicr review. For an agent to review a branch or PR, use request-agent-review.
---

# Request a user review

This is a handoff for human review, not approval to merge. It requires Git, tmux, `sesh`, and `tuicr`.

## Tracker handoff (primary orchestrator only)

Use tracking only if this assignment already has an active tracker and a known patch ID, or the primary orchestrator tells you so. If unsure, ask the orchestrator; `show` reads an existing session but does not establish that it belongs to this assignment. Never initialize or activate tracking for a standalone request, and children do not update the primary tracker. The normal standalone handoff below is unchanged.

For an active tracker, load the [session-tracker skill](../../packages/session-tracker/skills/session-tracker/SKILL.md) and resolve the absolute package directory from its installed `SKILL.md`. Use the existing `PI_SESSION_ID` and `PI_CODING_AGENT_DIR`; run `pnpm --dir "<absolute-package-dir>" exec tsx cli.ts --help` for JSON forms, from any project. Record each patch separately, even on the same branch. Use `review-set ID JSON` for blocked preparation, including the reason and actionable next step; set `humanAction` to the specific decision or action needed from the person when applicable (omit it for technical blockers). A window without a uniquely confirmed Tuicr session is blocked/unconfirmed, not open. Once verified, use `review-set` with state `open`, the absolute worktree, branch, full reviewed SHA or full base..tip, session:index and window name, absolute Tuicr JSON path, checks (including failures/not run), and next action. Resolve abbreviated refs and `^` to full SHAs first; never substitute the current branch tip for the reviewed revision. Keep the SHA used in Tuicr identity checks as well. Each `review-set` open creates a new opaque `handoffId`, even for the same revision and path. Capture the ID from that command’s returned snapshot and associate it with this specific handoff; recover the current ID from `pnpm --dir "<absolute-package-dir>" exec tsx cli.ts show` after resume.

After identifying and reading the matching feedback, use `review-complete ID JSON` with that handoff’s captured `handoffId`, exact recorded revision and Tuicr path, the actual outcome (`approved`, `changes-requested`, or `commented`) and next action. Do not infer approval from an empty comment list or a closed window; ask if the outcome is unclear. The ID is a concurrency token, not evidence that feedback belongs to a review. Verify the feedback against the original handoff and Tuicr identity; never relabel old feedback with a newer ID. If the origin is ambiguous, ask rather than record it. The command rejects stale feedback after replacement. An explicit approved outcome sets patch status to `done`; `changes-requested` sets it to `ready`, and `commented` sets it to `waiting`. Status is not approval: the recorded outcome supplies that evidence. None authorizes integration or changes reviewMode. On a revised diff record the new handoff; history preserves the previous review. If tracker recording fails, report it and do not claim it was recorded.

For example, after confirming the matching Tuicr session, capture the `handoffId` from the returned patch's `review`, or recover it with `show`. Once the person has supplied an outcome for that same handoff, substitute its captured values (not values from a later handoff):

```bash
pnpm --dir "<absolute-package-dir>" exec tsx cli.ts review-complete 01 '{"handoffId":"<captured-handoff-id>","revision":"<full-reviewed-sha>","tuicrPath":"/absolute/review.json","outcome":"approved","next":"Await integration decision"}'
```

A blocked or open review does not require stopping other independent runnable work within the agreed scope. Stop only the affected handoff when a prerequisite or permission is missing; report the decision needed. Do not stage or commit without permission.

## Request a review

1. Identify the slice name, absolute worktree path, slice branch, target feature branch, and intended changes. Verify the slice branch is checked out in that worktree. Leave the feature branch untouched. If the worktree, scope, or permission to commit is unclear, ask before staging.
2. Run the repository’s required pre-commit checks in the slice worktree. Stage only the intended changes and inspect the staged diff. If unrelated changes are already staged, stop and ask rather than unstaging or committing them. Create one review commit following repository conventions. Use the commit body to reorient a reviewer returning to the work: in two or three sentences, explain the problem this worktree solves and how this slice moves it forward. Leave implementation details to the diff and follow-up questions. Verify its contents against the intended slice and record the full SHA. If a required check, commit, or verification fails, stop this handoff and report it; when tracking is active, record the blocked preparation as above.
3. Load the `sesh` skill if it is not already in context. Identify the tmux session where the conversation is running. If `TMUX_PANE` names the chat pane, get its session with `tmux display-message -p -t "$TMUX_PANE" '#S'`. If the target cannot be determined reliably, ask rather than choosing or creating another session. Name the review window `review-<slice-name>`. If the worktree is associated with a task, subtask, issue, or other identifying to-do number, prefix the window name with that number and a hyphen (for example, `123-review-<slice-name>`). Use the known identifier as written, including leading zeros; do not invent one when none is known. Open a fresh background window in that session, starting in the slice worktree and showing only the review commit:

   ```bash
   sesh window connect "<review-window-name>" --new -b \
     -t "<current-tmux-session>" \
     -p "/absolute/path/to/slice-worktree" \
     -c 'tuicr -r "<sha>^..<sha>"; exec "$SHELL" -il'
   ```

   Substitute the actual values. `--new` ensures a fresh window, `-b` keeps focus on the chat, and the range excludes earlier commits. Keep the semicolon and `exec "$SHELL" -il`: after Tuicr exits (even on error), leave an interactive login shell in the worktree for the reviewer. Capture the returned `session:index` and verify that index and window name with `sesh window list -t "<current-tmux-session>"`. Verify by index, not name alone: `--new` can create duplicate names. If launching or verification fails, report the failure rather than claiming the review is open; record blocked preparation when tracking is active.
4. While the window is open, run `tuicr review list --repo "<absolute-slice-worktree>"`. Look for an active local session matching the review commit (see below). If uniquely identified, record its JSON `path` alongside the SHA in the handoff context so you can retrieve feedback later. If no matching session appears after a brief retry, report the window as open but the review as unconfirmed. A persistent shell alone does not prove Tuicr started. For an active tracker, record blocked preparation until the session is uniquely confirmed, then record the open handoff.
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

Report an empty comment list separately from a failed lookup. For an active tracker, record the actual outcome as above, using the recorded identity; reject stale results rather than overwriting a newer handoff. A completed review, even one with no comments, is not permission to merge.
