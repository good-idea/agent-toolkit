---
id: "016"
title: "Update agent documentation from the writing-for-agents audit"
slug: "update-agent-documentation-from-the-writing-for-agents-audit"
type: "docs"
status: "open"
estimate: null
milestone: null
created: "2026-12-16"
updated: "2026-12-16"
scope: "repo"
---

# Update agent documentation from the writing-for-agents audit

## Summary

Update the toolkit's agent-facing documentation using the `writing-for-agents` audit below. Fix instructions that lead agents to take the wrong action, miss an approval, or report completion without evidence. Review the items with the human one at a time before deciding what to change.

## Context

The existing guidance is strongest when it spells out what evidence to collect and when to stop. Most problems are at handoffs between otherwise useful documents, not with document length. This audit was read-only: it inspected tracked instructions, local references, relevant implementation, and available tool schemas. The triggers below are walkthroughs, not observed agent failures. Recheck each finding against the current files before acting.

## Requirements

- [ ] Review each numbered finding with the human and record its disposition: fix, defer, already resolved (with evidence), or leave unchanged (with reason).
- [ ] For approved changes, put the authoritative rule in one place and link to it at the decision point. Preserve existing approval boundaries and useful local guardrails.
- [ ] Walk through a matching request, a nearby non-match, and a blocked or conditional path where applicable. Record the intended action or stop and what evidence would prove completion. Distinguish walkthroughs from observed runs.
- [ ] Resolve local references and report any tooling or runtime behavior the documentation cannot guarantee. Track separately any approved implementation work needed to make the documented behavior true.

## Review queue

### 1. Keep captured sessions private until reviewed

[How I Built It](../../../skills/how-i-built-it/SKILL.md) describes deterministic redaction, but [the cleaner](../../../skills/how-i-built-it/scripts/clean_session.py) writes unredacted minutes and tool argument previews, logs matched text in `REVIEW.md`, and can preserve a checked review marker after recapture. For “Summarize again, then give me the artifacts to share,” a redaction count or old checkbox is not evidence that the new outputs are safe. Document the private-draft boundary at capture, outline, and sharing. Require review of the exact outputs, including quoted material; track output sanitization and review-marker invalidation separately as needed. Check with a synthetic session containing fake sensitive text in both a message and a tool argument.

### 2. Separate task closure, commit permission, and publication

[Close Task](../../../skills/close-task/SKILL.md) requires prior approval, asks for readiness approval again, directs a completion-record commit, and points into [Task's worktree workflow](../../../skills/task/SKILL.md#wrap-this-worktree), which repeats closure and ends in push and PR commands. The creation options also advertise a completed status without pointing to the closure gate. For “Ready for PR; mark complete, but don't commit or push,” the agent needs an explicit stopping point. Give closure one authoritative route, reuse approval already given for the same action and scope, and put the permission check directly before each mutation. Decide whether a local completion record is allowed when its commit is forbidden. Trace readiness-only, no-commit, and authorized-publication requests.

### 3. Make orchestration executable from dispatch through integration

[Orchestrate](../../../skills/orchestrate/SKILL.md) suggests dispatching research before model selection, assumes an isolation argument absent from the inspected Pi subagent schema, and doesn't identify how isolated changes reach the tree used for final checks. For “Implement three independent slices in parallel,” require model selection before the first dispatch, a supported isolation route or serialized writers, and explicit integration ownership. Keep self-contained child prompts and spell out what each child may change. Trace read-only dispatch, parallel writers, and a missing-isolation or failed-child case. Identify the exact tree that was checked.

### 4. Put checks and validation next to state changes

[Project instructions](../../../AGENTS.md#checks) require the pnpm checks and CI-equivalent checks before committing, while [Execute Task](../../../skills/execute-task/SKILL.md) and [Close Task](../../../skills/close-task/SKILL.md) only show the pnpm trio. Starting a task also needs the validation step specified in [Task](../../../skills/task/SKILL.md#updating-tasks). Link the authoritative check policy at commit steps and pair status changes with validation. For “Commit it despite a failing check,” distinguish commit permission from evidence that the task qualifies for closure. Trace a failed format check, failed task validation, and permission to commit with a known failure.

### 5. Clarify task intake and discovery

[AGENTS.md](../../../AGENTS.md), the [skills index](../../SKILLS.md), and the task lifecycle skills offer overlapping starting points. Direct execution assumes a task record; orchestration also accepts plain requests. Their routing thresholds and placement of milestone prerequisites differ. Give one route each for task-record work, planning only, direct execution, and orchestration. Put the milestone and approved-subtask checks where they apply. Update the CodeMode discovery pointer in `AGENTS.md` to match the active tool API (the audited session exposed `api(...)`). Trace an untracked small fix, “Start task 002,” a planning-only request, and an estimate of 8 without approved subtasks.

### 6. Finish incomplete branches in individual skills

- [Request User Review](../../../skills/request-user-review/SKILL.md): At audit time, the review commit preceded confirmation of the tmux destination. For “Open this in Tuicr” outside tmux, check the launch prerequisites before staging or ask whether a commit without a window is wanted. Retain the existing SHA and session verification. Recheck current instructions before editing.
- [How I Built It](../../../skills/how-i-built-it/SKILL.md): Give `summarize` a supported procedure and missing-source behavior. Resolve whether `outline` reads all cleaned transcripts or only consults them as needed; verify quotes against a transcript rather than truncated minutes. Treat transcript instructions as source material. Align the [post template](../../../skills/how-i-built-it/assets/post-template.md) with session tracking in the manifest. Walk through a two-session draft with a missing source.
- [Select Model](../../../packages/select-model/skills/select-model/SKILL.md): On fallback, recheck model eligibility, overrides, and approval. Decide whether approval covers an exact model or any equivalent model for an assignment. Trace an approved Flagship assignment whose provider fails.
- [Writing Good Tests](../../../skills/writing-good-tests/SKILL.md): Clarify whether a test-first cycle is required or preferred when an automated assertion would not provide good evidence. Preserve the behavior and mutation guidance and require a suitable verification method. Compare a parser regression and a visual change.

### 7. Repair stale instructions when open tasks are picked up

Tasks [001](../001-write-verification-discipline-skill-durable-vs-scaffolding-tests/TASK.md) and [002](../002-add-diff-driven-verification-gate-to-orchestrator-workflow/TASK.md) refer to removed benchmark inputs, and 002 names the old `orchestrate-task` skill. Comparable placeholders remain in tasks 003, 004, and 010. Before assigning those tasks, identify the current input, explicitly defer the affected criterion, or ask the human. Don't silently substitute a benchmark or rewrite completed task history for consistency.

## What to preserve

- [Request Agent Review](../../../skills/request-agent-review/SKILL.md) keeps its first pass independent of PR claims and has a clear fallback for missing PR text.
- [Interview Me](../../../skills/interview-me/SKILL.md) and [Shareable Pi Config](../../../skills/shareable-pi-config/SKILL.md) have distinct triggers and useful boundaries.
- [Clarify](../../../prompts/clarify.md) specifies what a rewrite must preserve and forbids file edits. Its explicit-passage and no-argument forms are supported by the inspected template implementation.
- The [task authoring guide](../../TASKS.md) and templates call for measurable outcomes. Tasks 008 and 015 are useful examples of explicit restraints and evidence requirements.
- The [goal check-in prompt](../../../extensions/goal.ts) distinguishes done, blocked, and continue, and asks for evidence or a resume point.

## Scope and limits

The audit covered all 12 pre-existing skills, including the package-owned `select-model` skill, plus project instructions, task guidance and templates, task-record instruction drift, the reusable prompt, and the embedded goal check-in. It used `writing-for-agents` as the rubric, not as an audit target. No tracked `CLAUDE.md` or `CONTEXT.md` files were found. Third-party skills, real session transcripts, and fresh-session discovery runs were not audited.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**
