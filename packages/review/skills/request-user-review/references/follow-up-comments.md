# Respond to feedback on a follow-up

Use this when presenting an updated slice, not when merely retrieving feedback.

1. Read the [previous round's threads](../SKILL.md#when-the-user-says-the-review-is-done) using its recorded worktree, target and round. Include earlier items still awaiting reviewer verification. Keep the original thread ID, reviewed range and round, file, side, and location. Check outdated anchors against the new diff before citing a new location.
2. Working-tree rounds on the same branch share a target. Switching to a pinned tip or another branch can change it. Reply in the original thread, not a similarly located thread on another target. Recheck the target and latest comments before writing. Skip duplicate responses and resolved threads; replying reopens them. Don't resolve on the reviewer's behalf.
3. For each open item, identify the new round and range, explain the change or answer, and state **Addressed — please verify**, **Answered — please verify**, or **Open**. Pass the response as plain text on stdin:

   ```bash
   lumiere thread reply "<thread-id>" --repo "<absolute-slice-worktree>" --author "<agent-name>" --stdin <<'REPLY'
   <status, new round and range, response, and verified location if relevant>
   REPLY
   lumiere thread show "<thread-id>" --repo "<absolute-slice-worktree>" --json
   ```

4. Verify the reply on the original target. Summarize outstanding items and responses in chat alongside the new review; don't promise old threads will appear in the new diff. If writing or verification fails, report what couldn't be confirmed and give the response in chat.
