---
name: plan-task
description: >
  Scope and agree on a task's direction before choosing direct execution or
  orchestration. Use for initial task planning or when starting implementation.
---

# Plan Task

Read the request or TASK, relevant guidance, and enough of the actual work to understand its scope. Scan similar tasks for existing requirements or duplication. If the cause is unknown, agree on a bounded investigation first; use its findings to plan the change.

Respect human-owned estimates: never set or change one. A task estimated 8 or higher needs human-approved subtasks before full planning or execution; `null` means decide from the actual scope. Follow the [`task` skill](../task/SKILL.md) for task rules.

For small, obvious work, give a brief scope preview. For moderate, complex, or refactor-risk work, investigate enough to present 2–3 real approaches with tradeoffs and recommend the smallest complete approach. Do not manufacture alternatives when there are no meaningful choices. Use `ask_user` to agree on direction before implementation when a decision is needed.

Describe outcomes, boundaries and non-goals, reviewable working slices, and verification in broad strokes. For complex batches, separate necessary preparatory refactoring from behavior changes where practical; avoid unrelated cleanup. Mention known affected areas or files when useful, but avoid prematurely locking in files, signatures, or implementation steps. An existing TASK may record the agreed direction and broad slices; no extra plan document is required.

When commits are expected and timing is not already clear, ask once about commit timing: automatically commit verified slices, or request approval before commits. Plan approval alone is not commit authorization. Respect an already explicit instruction, including no commits, without asking again. Agents and slices do not each require a commit.

Planning is never perfect. Implementers should research details and adapt within the agreed bounds; propose changes and ask before materially expanding scope, changing approach, or moving slice boundaries. Once direction is settled, choose [`execute-task`](../execute-task/SKILL.md) or [`orchestrate`](../orchestrate/SKILL.md) based on the work, carrying the agreed bounds and commit policy forward.
