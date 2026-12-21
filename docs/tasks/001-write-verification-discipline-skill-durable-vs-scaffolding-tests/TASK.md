---
id: '001'
title: 'Write verification discipline skill (durable vs scaffolding tests)'
slug: 'write-verification-discipline-skill-durable-vs-scaffolding-tests'
type: 'feature'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
scope: "writing-good-tests"
---

# Write verification discipline skill (durable vs scaffolding tests)

## Summary

Write a skill (or extend `writing-good-tests`) that gives agents an explicit
policy for when to write tests, what kind, and when to delete them — instead
of the current vague "test your work" guidance that leads to over-mocked or
unnecessary suites getting written and then deleted by hand.

## Context

From the source conversation: tests can serve two different purposes.
**Durable tests** protect meaningful behavior and must justify their ongoing
maintenance cost (behavioral, not implementation-coupled, minimal mocking).
**Scaffolding tests** exist only to give a lower-capability sub-agent a
deterministic red→green gate while it works, and should be discarded unless
they separately qualify as durable. Today's guidance doesn't distinguish
these, so agents write scaffolding-quality tests and leave them in the repo,
or avoid TDD because "not everything needs a test" isn't accompanied by
"but here's when it does."

This is a **skill-only** change — no new tools, no orchestrator changes
(those are Task 001/(task removed)). It should be independently valuable and
independently measurable.

## Requirements

- [ ] Skill content instructs agents to:
  - prefer TDD when desired behavior can be expressed clearly and
    deterministically before implementation (with examples of good/poor
    candidates, e.g. parsers/validation/business logic vs. visual
    styling/animation feel)
  - distinguish durable tests from scaffolding tests explicitly, using
    roughly the framing from the source conversation
  - remove scaffolding tests before completion unless they're promoted
  - not create automated tests merely to demonstrate work was done —
    "verification is required; new automated tests are not"
- [ ] Decide where this lives: new skill vs. extending
      `skills/writing-good-tests/SKILL.md`. Default to extending the
      existing skill unless there's a good reason to split it — check for
      overlap/contradiction with its current guidance first.
- [ ] Run against 2 of the (task removed) benchmark tasks (in `meljac`) with the
      skill enabled vs. the (task removed) baseline. Compare: are scaffolding-only
      tests left behind? Is test quality (per your own judgment) better or
      about the same? Token usage delta?
- [ ] Update the skill based on what the benchmark runs reveal — this task
      isn't done until at least one round of "write it, run it, notice
      what's still wrong, fix it" has happened.

## Approach

- Read `skills/writing-good-tests/SKILL.md` first; this task should
  not duplicate or contradict it.
- Keep the instruction closer to a short policy than a rubric — the rubric
  (measurable dimensions, deterministic accept/reject) is explicitly Task
  003's job, built on an annotated dataset. This task should not try to
  invent that rubric from first principles.
- Reuse the source conversation's example structure (durable vs. scaffolding
  test definitions, TDD candidate/non-candidate lists) as a starting draft,
  adapted to this toolkit's voice.

## Sub Tasks

Not expected to need subtasks.

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
