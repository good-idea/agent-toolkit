---
id: '000'
title: '[Task Title]'
slug: 'template'
type: 'feature' # feature|bug|enhancement|chore|research|fix|docs|refactor|test
status: 'open' # open|in-progress|blocked|completed|cancelled
estimate: null # Human-set only; 1, 2, 3, 5, 8, 13, or 21
milestone: null
created: '2025-01-01'
updated: '2025-01-01'
---

# [Task Title]

## Summary

Brief description of what needs to be accomplished.

## Context

Why this is needed and any relevant background information.

## Requirements

- [ ] Specific requirement or acceptance criteria
- [ ] Another measurable outcome
- [ ] Clear definition of done

## Approach

High-level strategy or implementation notes (if known).

## Subtasks

Create files in `./subtasks/` only when this task needs to be broken into independently trackable work. List each created subtask here with a link to its `SUBTASK.md` file.

---

## Postmortem

**Models:** Run `/session` and record the models used.

**Learnings:**
<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. -->

<!--
## Template Instructions

This template provides a minimal starting point. Feel free to:

### Add sections as needed:
- **Dependencies** - Other work that must complete first
- **Technical Details** - Architecture, design decisions
- **Resources** - Links to designs, docs, or references
- **Discussion** - Open questions, trade-offs
- **Testing Strategy** - Specific test requirements
- **Rollout Plan** - Deployment or migration steps

### Remove sections that don't apply:
- Small bugs might not need an Approach section
- Simple features might not need subtask breakdown
- Research items might not have clear Requirements

### Keep it natural:
- Write for both humans and agents
- Focus on clarity over structure
- Add detail where it helps, skip where it doesn't

### Directory structure:
```
docs/tasks/001-feature-name/
├── TASK.md           # This file
└── subtasks/         # Optional, only if breaking down
    ├── 001-subtask-name/
    │   └── SUBTASK.md
    └── 002-subtask-name/
        └── SUBTASK.md
```
-->
