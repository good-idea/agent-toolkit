# Carry feedback into the next local review

Use this when requesting another round on a slice after the reviewer left comments. Do not write anything when merely retrieving feedback.

1. Read the previous round's saved comments by JSON path. Keep the original session intact. Carry forward new feedback and any earlier items still awaiting a reviewer decision. Reuse each original comment ID, reviewed SHA, and location (including diff side for inline comments); don't treat a prior agent annotation as a new request.
2. After verifying the new review session, read its comments and add one explicitly agent-authored note per item not already carried forward for that round. Include the original question or request, its reference, the response (including what changed or why not), and a status such as **Addressed — please verify**, **Answered — please verify**, or **Open**. Only treat an item as closed when the reviewer confirms it; don't delete a comment to simulate resolution.
3. Anchor the note to the relevant line only if you verify that the line and side are visible in the new diff and still mean what you intend. Otherwise use a file note if the relevant file is in the diff, or a review-level note if it isn't. Include the original location even when the new anchor differs. Do not copy old line numbers blindly.

   ```bash
   tuicr review add --session "<new-session-json-path>" \
     --username "<agent-name>" -- "<original feedback, reference, status, and response>"
   ```

   Omitting a target creates a review-level note. For file scope add `--target-file "<path>"` before `--`; for inline scope also add `--line <number> --side new` (or `old` for the old side).
4. Read back the notes with `tuicr review comments` to verify they landed. Tell the reviewer the notes are in the comment navigator (`Tab` to focus; `m` / `M` jump in the diff). If writing fails, give the responses in chat and say they weren't added to Tuicr.

## What Tuicr 0.31 supports

- **Local reviews:** `review add` creates a standalone draft comment, not a threaded reply. There is no local resolve/reopen state or unresolved/outdated thread filter. File and hunk review marks are not comment resolutions.
- **New pinned range:** Prior comments stay in the old session; they aren't imported into the new range. Use `:sessions` or `review comments --session <path>` for the originals. A live symbolic range such as `base..HEAD` can advance on `:e` and retain comments, but it doesn't reliably re-anchor them: a comment can keep its old coordinates in storage without appearing inline if the row is gone, or those coordinates may now refer to different code. A reload can also replace the saved session path. Don't switch an existing pinned handoff to symbolic ranges to preserve threads.
- **GitHub PR reviews:** `:comments unresolved` shows unresolved, non-outdated remote threads by default; `:comments all` includes resolved and outdated threads. Use GitHub itself for replies and resolve/reopen actions. Local draft notes aren't remote replies. Don't create, post to, or modify a PR as part of a local handoff.

See the Tuicr 0.31 [review CLI](https://github.com/agavra/tuicr/blob/v0.31.0/docs/REVIEW_CLI.md), [keybindings](https://github.com/agavra/tuicr/blob/v0.31.0/docs/KEYBINDINGS.md), and [GitHub integration](https://github.com/agavra/tuicr/blob/v0.31.0/docs/GITHUB.md).
