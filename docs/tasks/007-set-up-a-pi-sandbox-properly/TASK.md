---
id: "007"
title: "Set up a Pi sandbox properly"
slug: "set-up-a-pi-sandbox-properly"
type: "chore"
status: "open"
estimate: null
milestone: null
created: "2026-09-17"
updated: "2026-09-17"
scope: "sandbox"
---

# Set up a Pi sandbox properly

## Summary

Set up a proper sandbox configuration for Pi so agent-run commands and tool calls are contained and don't require manual approval prompts for routine, safe operations, while still protecting the host system from risky actions.

## Context

Pi currently relies on ad-hoc permission prompts rather than a configured sandbox. A "grown up" sandbox setup should define what's allowed by default (reads, local builds/tests, git operations within the repo) versus what still requires explicit confirmation (destructive git operations, network access, changes outside the project directory), following the same reversibility/blast-radius principles already used in this repo's agent guidelines.

## Requirements

- [ ] Research Pi's sandboxing capabilities/config options and document them
- [ ] Define a sandbox policy (allowed paths, network access, command allowlist/denylist) appropriate for this repo and its worktrees
- [ ] Configure the sandbox (e.g. in Pi settings/config files) and verify it applies across worktrees
- [ ] Document the setup and rationale so it can be reproduced in other projects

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
