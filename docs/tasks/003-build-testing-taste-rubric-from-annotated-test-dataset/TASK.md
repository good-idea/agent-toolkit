---
id: '003'
title: 'Build testing-taste rubric from annotated test dataset'
slug: 'build-testing-taste-rubric-from-annotated-test-dataset'
type: 'research'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
scope: "writing-good-tests"
---

# Build testing-taste rubric from annotated test dataset

## Summary

Formalize the "sense" behind why some agent-written tests get deleted
(brittle, over-mocked, low value) into a measurable rubric: an annotated
dataset of real tests, a small set of extracted dimensions, and a policy
(evaluator + deterministic code) that predicts keep/promote/remove
decisions — then wire it into Task 002's verification gate as the
test-quality review step.

## Context

This is explicitly a two-step process per the source conversation: don't ask
an evaluator "is this a good test?" directly — decompose "taste" into
observable dimensions (behavioral value, implementation coupling,
duplication, mock dependence/justification, maintenance burden) that
`evaluate_choice` can assess from evidence, then apply _your own_ threshold
policy in deterministic code on top. The rubric encodes taste; the evaluator
supplies the fuzzy measurements. This depends on (task removed)
(`evaluate_choice`) for the evaluation mechanism, and benefits from Task 001
(shared vocabulary for durable vs. scaffolding tests) already existing.

## Requirements

- [ ] Annotate 20–30 real tests — pulled from `meljac` and/or other real
      repos you've worked in — that you've previously kept, deleted, or
      specifically liked/disliked, with a short note on _why_ for each.
- [ ] From that dataset, extract 6–10 candidate dimensions (e.g. behavioral
      value, implementation coupling, duplication, mock dependence, mock
      justification, maintenance burden) — derive these from the actual
      annotations, don't just adopt the source conversation's list
      unexamined.
- [ ] For each dimension, define an `evaluate_choice` question with a fixed
      set of levels (e.g. low/medium/high) and confirm it can be answered
      from artifacts an agent actually has (the test, the implementation,
      the requirement, nearby tests) — spot-check a handful from the
      dataset.
- [ ] Write the deterministic policy layer (simple rule-based
      keep/promote/remove logic over the dimension outputs) and validate it
      against your annotated dataset: what % of your own keep/delete
      decisions does it reproduce? Investigate disagreements — bad
      dimension, bad threshold, or a genuinely defensible difference of
      opinion?
- [ ] Wire the resulting evaluator + policy into Task 002's verification
      gate as the test-quality review step (tests written during a task get
      run through this before being counted as "durable" in the QA handoff
      report from (task removed)).
- [ ] Run against a (task removed) benchmark task that involves writing new tests;
      compare test-suite composition (kept/removed/promoted) against the
      (task removed) baseline and against your own judgment of the same diff.

## Approach

- Do the annotation work first and let the dimensions fall out of it —
  resist starting from the source conversation's dimension list as gospel;
  treat it as a hypothesis to check against real examples.
- Keep the policy layer genuinely simple (if/else thresholds) so it stays
  legible and editable, per the source conversation's point that the rubric
  should live in code you can read and adjust, not in a black-box prompt.
- This task is allowed to be more exploratory/iterative than most — the
  dataset-and-policy validation step (does it reproduce your own decisions?)
  is the real gate, not a fixed line count of dimensions.

## Sub Tasks

- [ ] Annotate dataset + extract dimensions
- [ ] Implement evaluator questions + deterministic policy, validate against
      dataset
- [ ] Wire into the verification gate (Task 002) and run against a benchmark
      task

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
