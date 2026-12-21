---
id: "014"
title: "Consolidate worktree and Worktrunk tooling"
slug: "consolidate-worktree-and-worktrunk-tooling"
type: "chore"
status: "open"
estimate: null
milestone: null
created: "2026-11-26"
updated: "2026-11-26"
scope: "worktrees"
---

# Consolidate worktree and Worktrunk tooling

## Summary

Consolidate the repository's worktree lifecycle and Worktrunk setup into a coherent, documented workflow. Reduce duplicated or conflicting scripts and guidance while preserving the repository's safety requirements and existing useful behavior.

## Context

Worktree handling is currently described in agent guidance, while Worktrunk tooling and repository-specific lifecycle needs may be configured separately. A focused review should establish what Worktrunk can own, what remains repository policy, and how contributors and agents use the combined workflow.

## Requirements

- [ ] Inventory existing worktree and Worktrunk configuration, scripts, and documentation; identify overlaps and behaviors that must be preserved.
- [ ] Define a single recommended workflow for creating, entering, and cleaning up task worktrees with Worktrunk, including the boundary between Worktrunk commands and repository-specific policy.
- [ ] Consolidate or remove superseded setup, scripts, and guidance without weakening protections around working in the current worktree or making destructive cleanup implicit.
- [ ] Document prerequisites, common commands, and recovery/cleanup behavior for contributors and agents.
- [ ] Verify the documented workflow against the actual configuration and test any changed scripts or tooling; report platform or environment limitations.

## Approach

Inspect the repository configuration and installed Worktrunk capabilities before choosing an integration. Keep policy-specific safeguards explicit, avoid duplicating functionality already provided by Worktrunk, and prefer a small, reversible change over introducing a parallel wrapper.

## Subtasks

Create files in `./subtasks/` only when this task needs to be broken into independently trackable work. List each created subtask here with a link to its `SUBTASK.md` file.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
