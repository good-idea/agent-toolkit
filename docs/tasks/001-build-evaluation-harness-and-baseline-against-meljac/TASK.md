---
id: '001'
title: 'Build evaluation harness and baseline against meljac'
slug: 'build-evaluation-harness-and-baseline-against-meljac'
type: 'research'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
---

# Build evaluation harness and baseline against meljac

## Summary

Every later task in this milestone claims to improve accuracy, code quality,
token usage, or consistency. None of that is measurable without a fixed set
of benchmark tasks and a documented baseline run. This task builds that
harness against `~/Sites/meljac/meljac` and produces the baseline every
later spike will be compared to.

## Context

`meljac` is a large, active application (API + frontend, Drizzle/Postgres,
Monday.com integration, Stripe, etc.) with its own task workflow
(`docs/tasks/`), which makes it a realistic testbed: real code, real
conventions, real test suites to have opinions about. This milestone's other
tasks (verification gate, testing-taste rubric, decision primitives) all
need something concrete to run against, and a shared scorecard so "did this
help?" has an answer instead of a vibe.

## Requirements

- [ ] **Identify 3–5 benchmark tasks** in `meljac` of graded complexity, picked
      from real, currently-open work (not invented busywork). At minimum
      cover:
  - one small, well-scoped bug fix or enhancement (comparable to task 173,
    "make admin companies list searchable")
  - one task with a visual/interaction surface, where a naive
    implementation could introduce an unrequested change worth catching in
    review (the Accordion-animation scenario from the source conversation
    is the template — the task doesn't need a UI component to fit this
    shape, but should have _some_ aspect a shallow verification pass could
    miss)
  - one task large enough to plausibly need a model-routing or
    architectural-placement decision (i.e. a decision Task 005/006's
    `evaluate_choice`/`select_subagent_model` could plausibly help with)
  - record why each was chosen and what it's meant to stress-test
- [ ] **Define the scorecard** with concrete, repeatable measurements:
  - _Accuracy_ — requirements met (checklist-style, from the meljac task's
    own `## Requirements`), regressions introduced, whether the change
    matches what a careful human reviewer would have shipped
  - _Code quality_ — a short rubric (readability, scope discipline, test
    quality per whatever this milestone's later tasks define — note this
    may only partially exist yet at this stage) plus your own qualitative
    read
  - _Token usage / cost_ — total tokens and $ cost per benchmark task run,
    broken down by phase if the workflow has phases (investigation,
    implementation, verification)
  - _Consistency_ — run each benchmark task 2–3 times independently; note
    variance in approach, output quality, and cost
- [ ] **Record a baseline run** using the current toolkit (unmodified
      `execute-task`/`orchestrate-task` skills, no verification gate, no
      decision primitives) against all benchmark tasks, scored against the
      above. Store results somewhere durable and referenceable (e.g.
      `docs/evals/001-baseline/` in this repo, or a subtasks file here) —
      not just in this task's Postmortem.
- [ ] Document how to re-run the harness so later tasks (002–008) can produce
      comparable numbers without re-deriving the method each time.

## Approach

- Treat "identify benchmark tasks" as its own investigation: read
  `~/Sites/meljac/meljac/docs/tasks/` for open tasks, favor ones with clear,
  checkable requirements (so accuracy is scoreable) and real stakes (so code
  quality differences are visible).
- Keep the scorecard lightweight enough to actually use every time — a
  short Markdown template per run, not a dashboard.
- The baseline run doesn't need every benchmark task fully merged in
  `meljac`; it needs comparable, honestly-scored attempts. Working in
  disposable branches/worktrees in `meljac` is fine.
- This task will be somewhat exploratory — resist the urge to over-build
  the harness before knowing what later tasks actually need from it.

## Sub Tasks

Not expected to need subtasks — this is investigation plus a documented
method and one baseline run, not a system to build.

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
