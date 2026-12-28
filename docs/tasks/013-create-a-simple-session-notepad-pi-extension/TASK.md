---
id: "013"
title: "Create a simple session-notepad Pi extension"
slug: "create-a-simple-session-notepad-pi-extension"
type: "feature"
status: "cancelled"
estimate: null
milestone: null
scope: "session-notepad"
created: "2026-11-25"
updated: "2026-12-28"
---

# Create a simple session-notepad Pi extension

## Summary

Create a small Pi extension that gives each session a persistent, user-editable notepad for durable notes and reminders.

## Closure

Retired in favor of the [Session Tracker MVP (#019)](../019-build-the-session-tracker-mvp/TASK.md). The standalone notepad implementation was not merged.

## Context

Session work can benefit from lightweight notes that persist across turns and session resume without adding note content to every model prompt. The extension should use Pi's session persistence rather than external files or a separate database, and should make note access explicit through a focused command/tool interface.

## Requirements

- [ ] Implement a Pi extension in `packages/` with a focused notepad interface for viewing, adding, replacing, and clearing the current session's notes.
- [ ] Persist note state in session data so it survives session reload/resume; keep it scoped to the current session.
- [ ] Keep stored notes out of model context unless explicitly retrieved or requested through the interface.
- [ ] Validate inputs and handle empty notes, malformed persisted data, and sessions with no prior notepad state safely.
- [ ] Register the extension in the nested package manifest and root `package.json` Pi manifest; document default toolkit loading and optional standalone installation.
- [ ] Add behavior-focused tests for persistence, session isolation, note operations, and invalid/empty input handling.
- [ ] Pass repository type-check, lint, test, and CI-equivalent checks.

## Approach

Review the installed Pi extension API and existing repository extension packages before implementation. Keep the first version deliberately small: session-backed storage, a clear user/agent interaction surface, and concise usage documentation. Avoid filesystem-backed notes, cross-session search or sharing, synchronization, and rich-text features unless required by findings during implementation.

## Subtasks

Create files in `./subtasks/` only when this task needs to be broken into independently trackable work. List each created subtask here with a link to its `SUBTASK.md` file.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
