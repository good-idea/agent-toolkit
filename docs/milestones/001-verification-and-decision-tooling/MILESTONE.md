---
id: '001'
title: 'Verification and Decision Tooling'
slug: 'verification-and-decision-tooling'
status: 'open' # open|in-progress|completed|cancelled
created: '2026-09-17'
updated: '2026-09-17'
---

# Verification and Decision Tooling

## Goal

Turn a set of ideas about agent workflow (from a design conversation about
verification discipline, testing taste, and bounded decision primitives like
TypeSafe's Jev/"System One" models) into concrete, measured improvements to
this toolkit's skills and tools. Each slice is a development spike: build
something small, run it against real tasks in the `meljac` project, and
measure accuracy, code quality, token usage, and run-to-run consistency
against a baseline before deciding whether it earns a permanent place in the
toolkit.

The throughline across slices is reducing how much of the orchestrator's work
is open-ended LLM judgment where it doesn't need to be — either by adding an
explicit verification gate before work is presented as done, or by routing
bounded decisions (model selection, test-need assessment, architectural
placement) through a constrained decision primitive instead of free-form
reasoning.

## Scope

### In scope

- An evaluation harness: a fixed set of benchmark tasks in `meljac`, a
  scorecard (accuracy, code quality, token usage, consistency), and a
  baseline run to compare every later spike against.
- A verification discipline skill: durable vs. scaffolding test taxonomy, a
  diff-driven verification gate, and a QA handoff report with a
  diff-specific manual checklist.
- A testing-taste rubric: an annotated dataset of tests you've kept/deleted,
  decomposed into measurable dimensions, encoded as evaluator + deterministic
  policy, wired into the verification gate as a test-quality review step.
- A bounded decision primitive (`evaluate_choice`) and one or two predefined
  decision tools (e.g. model routing), first backed by an ordinary LLM
  adapter, with a Jev-backed swap evaluated later if/when access allows.
- A `postmortem` skill that captures friction and misfires from real task
  work and turns them into proposed diffs against the toolkit's own skills,
  filed as normal tasks.

### Out of scope

- Building or depending on TypeSafe/Jev infrastructure that doesn't exist
  yet — treat it as a contingent, swappable backend, not a dependency for
  the milestone to land.
- Rewriting `meljac`'s own application code beyond what benchmark tasks
  naturally require; `meljac` is a testbed, not a deliverable of this
  milestone.
- A general-purpose "improvements backlog" product — start with the
  postmortem skill writing plain task files; formalize further only if it
  proves useful.

## Background

This milestone originated from a ChatGPT conversation (see task 001 for the
source material) that covered three related ideas: (1) a verification
discipline distinguishing durable tests from throwaway scaffolding tests and
gating "done" on a diff audit rather than the original requirements alone;
(2) formalizing "testing taste" (why some tests get deleted for feeling
brittle or over-mocked) into a rubric with measurable dimensions; and (3)
using a constrained decision primitive (bounded choices + evidence, as
opposed to open-ended generation) for recurring judgment calls like model
routing, bug-hypothesis evaluation, and architectural placement — with
TypeSafe's Jev proposed as a future backend for that primitive.

Rather than write these directly into `AGENTS.md`/skills on faith, each idea
is being treated as a spike: implement a small version, run it against real
tasks, and measure whether it actually helps before it becomes a durable
part of the toolkit.

## Scope (tasks)

- [ ] 001 — Build evaluation harness and baseline against meljac
- [ ] 002 — Write verification discipline skill (durable vs scaffolding tests)
- [ ] 003 — Add diff-driven verification gate to orchestrator workflow
- [ ] 004 — Add QA handoff report with diff-specific manual checklist
- [ ] 005 — Build evaluate_choice decision primitive (LLM-backed)
- [ ] 006 — Add select_subagent_model decision tool
- [ ] 007 — Build testing-taste rubric from annotated test dataset
- [ ] 008 — Create postmortem skill for a living toolset

## Sequencing

Tasks in this milestone build on each other. Task 001 (harness + baseline)
should land first since every other task's evaluation depends on it. Within
the remaining slices:

```
001 (harness + baseline)
  → 002 → 003 → 004 (verification discipline, ships value immediately)
  → 005 → 006 (decision primitives)
  → 007 (testing-taste rubric, consumes 005's evaluate_choice; benefits from 002/003)
008 (postmortem skill) can start any time; it only needs the existing task
workflow.
```

## Notes

- All evaluation runs happen against `~/Sites/meljac/meljac`. Benchmark
  tasks are identified as part of task 001, not chosen in advance.
- Each task's "Requirements" should include an explicit comparison against
  the Task 001 baseline (or the most recent prior spike) — accuracy, code
  quality, token usage, consistency — not just "implemented."
- If TypeSafe/Jev access becomes available during this milestone, evaluate
  it as an additional task rather than blocking on it.
