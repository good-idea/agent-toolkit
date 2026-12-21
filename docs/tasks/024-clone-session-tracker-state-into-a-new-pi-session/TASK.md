---
id: "024"
title: "Clone Session Tracker state into a new Pi session"
slug: "clone-session-tracker-state-into-a-new-pi-session"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-12-20"
updated: "2026-12-20"
scope: "session-tracker"
---

# Clone Session Tracker state into a new Pi session

## Summary

Add an explicit Session Tracker clone operation so a Pi conversation forked into another worktree can continue the same plan without reconstructing it from chat.

## Context

Pi binds each session to its original working directory. Forking into another worktree preserves the conversation but assigns a new session ID, so Session Tracker starts with no state. In a real worktree handoff, copying the snapshot and event history under the source lock restored focus and the return trail. That required manually identifying both session IDs, checking storage, and copying files with the correct permissions.

## Requirements

- [ ] Provide an explicit clone command (proposed: `tracker clone --from <session-id>`) that targets the current Pi session. Preview the source and what will carry forward without writing; require an explicit apply action.
- [ ] Preserve threads, patches, dependencies, focus, return trail, and readable event history. Record the source session and revision in the destination's history. Keep the source unchanged.
- [ ] Refuse self-clones, an existing destination (including an incomplete tracker), missing or invalid source state, and unsafe storage. Read the source snapshot and history consistently under its lock. Publish the destination without overwriting concurrent state or leaving a partial tracker on failure.
- [ ] Treat worker, worktree, tmux, and review references as historical until re-verified in the destination. Preserve evidence of past decisions without treating a copied open handoff as current or dispatching work again.
- [ ] Document how to fork a Pi conversation into a new worktree, preview and clone its tracker, and check the result. Do not clone automatically on every Pi fork.
- [ ] Test preview, successful recovery into a fresh session, source preservation, refusal paths, and destination publication failure. Verify one worktree handoff end to end.

## Approach

Reuse the existing Session Tracker storage validation and locking. Start with a same-machine, same-agent-directory clone; shared live trackers, cross-machine import, and automatic Squire re-parenting are out of scope.

See the [Session Tracker guide](../../SESSION-TRACKER.md) and the [MVP task](../019-build-the-session-tracker-mvp/TASK.md).

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
