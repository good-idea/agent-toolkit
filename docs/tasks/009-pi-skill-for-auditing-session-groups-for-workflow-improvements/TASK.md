---
id: "009"
title: "Pi skill for auditing session groups for workflow improvements"
slug: "pi-skill-for-auditing-session-groups-for-workflow-improvements"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-09-17"
updated: "2026-09-17"
scope: "audit-sessions"
---

# Pi skill for auditing session groups for workflow improvements

## Summary

Build a Pi skill that audits a group of related sessions (identified by the `project-session` identifier/tags from task 008) and surfaces workflow improvement opportunities.

## Context

Once sessions are consistently tagged, we can analyze groups of sessions from the same project/task to find recurring inefficiencies or missed opportunities in how agents worked. Example findings this skill should look for:

- Better sub-agent model selection (e.g. overuse of expensive models for simple tasks, or underuse of capable models for complex ones)
- Better use of dynamic workflows (e.g. work that should have been parallelized/orchestrated but wasn't)
- Better use of structured/repeatable decision tooling (e.g. `ask_user`/interview-style flows) where ad-hoc guessing occurred instead

## Requirements

- [ ] Depends on task 008's session tagging convention being in place
- [ ] Define what "a group of sessions" means for this skill's input (e.g. all sessions sharing a `project-session` tag)
- [ ] Implement the skill to read/analyze the relevant session transcripts
- [ ] Produce a report of concrete, actionable workflow-improvement findings (model selection, orchestration usage, decision-tooling usage, and any other patterns worth flagging)
- [ ] Document how to invoke the skill and interpret its output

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
