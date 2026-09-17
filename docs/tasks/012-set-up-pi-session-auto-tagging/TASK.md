---
id: "012"
title: "Set up Pi session auto-tagging"
slug: "set-up-pi-session-auto-tagging"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-09-17"
updated: "2026-09-17"
---

# Set up Pi session auto-tagging

## Summary

Auto-tag Pi sessions with a consistent, structured identifier rather than arbitrary free-text tags, so sessions can reliably be grouped and queried later (e.g. by an auditing skill).

## Context

Sessions currently aren't tagged in a consistent, machine-parseable way. We want each session to carry a project identifier and other useful metadata (such as the worktree/task ID it ran in) so groups of related sessions can be identified programmatically. Rather than a generic "tag" field, we likely want a more specific identifier, e.g. a `project-session` field/convention, plus room for other misc tags.

## Requirements

- [ ] Decide on the tagging scheme/convention (e.g. `project-session` identifier format, additional tag fields like worktree/task ID)
- [ ] Implement automatic tagging when a Pi session starts (via hook, extension, or config)
- [ ] Ensure tags are consistent across worktrees for the same project
- [ ] Document the tagging convention so other tooling (e.g. the session-auditing skill) can rely on it

## Approach

High-level strategy or implementation notes (if known).

## Subtasks

Create files in `./subtasks/` only when this task needs to be broken into independently trackable work. List each created subtask here with a link to its `SUBTASK.md` file.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**
<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
