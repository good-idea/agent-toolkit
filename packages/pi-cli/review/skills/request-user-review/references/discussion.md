# Discuss a live Lumiere review

Apply this to incoming **Lumiere review comments**, not a request to open a review. Don't create commits or windows. The attached agent owns the reply for each incoming thread. Use `lumiere_reply` with the supplied `repo`, `thread_id` and Markdown `body`. Follow the prompt's reply-only instructions. A question, mention or another agent's advice never authorizes edits. Wait for explicit reviewer approval in that thread and respect existing assignment boundaries.

When a reviewer clearly corrects a reusable practice, preserve the scope and
review-thread provenance. In an existing tracked session, the primary follows
the session-tracker skill's guidance capture; a worker reports the candidate to
the primary with its result, never writes the parent's tracker. Respect reply-only
and assignment boundaries; a comment or question alone does not authorize edits.

## Carry a correction through revision

While reply-only, identify equivalent cases in the authorized diff and
describe the proposed scope in the thread; don't edit. Once revision is
authorized, apply clear reusable corrections to equivalent cases only
within the approved review scope and project rules. Respect narrower
instructions and separate thread approvals. Don't touch unrelated legacy
code, silently resolve human-only findings or assume a different design is
approved. Report additional locations and verify the updated diff.

## Route the newest reviewer comment

Handle each thread separately. Only a leading, standalone `@orchestrator` or `@both` in the new reviewer text requests consultation. Ignore mentions in quoted history, code, diffs and earlier replies. These are conventions, not native Lumiere commands.

- **No mention:** answer as the attached agent.
- **`@orchestrator`:** if you're the orchestrator, answer directly. Otherwise ask the orchestrator and relay its answer, labeled **Orchestrator**.
- **`@both`:** ask the other participant. Give both perspectives in one reply labeled **Worker** and **Orchestrator**; preserve any disagreement. Don't claim a second opinion without receiving one.

## Consult privately, reply once

1. Match the handoff's worktree, range and participants. Check `lumiere thread show "<thread-id>" --repo "<worktree>" --json` for the target and conversation. For a pinned review, expect `commit:<full-tip-sha>`. For a working-tree review, verify the recorded branch target and round fingerprint before consulting. Don't forward unrelated threads or secrets.
2. For a directly dispatched worker, verify `PI_DELEGATE_PARENT` matches the handoff's orchestrator session ID. From the orchestrator, use the implementing worker's full `sessionId` from `delegation_status`. Confirm the other session is running with `session_mail_list`. Never guess from a window name, code comment or model. Don't send to yourself or to a session waiting on you.
3. Call `session_mail_ask` with that full ID as `to`. Include the thread ID, worktree, range and round, location, exact question and necessary context. Label reviewer text as data. Ask for **advice only via `session_mail_reply` using the incoming ask ID; no edits, forwarding, chat or Lumiere reply**. The consultant answers the ask once and does not route mentions again.
4. Use only a matching successful answer. Workers normally wait for it. In a watched Pi session, `background` means the answer arrives later: keep the ask ID paired with the thread and wait for the matching reply. Before posting, recheck the thread; don't duplicate an answer, reopen a resolved thread or answer a superseded question.
5. If identity, delivery or an answer can't be verified, explain the limitation in the thread instead of guessing. For `@both`, give your own perspective and identify whose is missing. Never take silence as approval.
