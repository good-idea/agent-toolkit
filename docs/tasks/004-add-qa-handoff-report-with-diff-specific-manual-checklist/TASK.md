---
id: '004'
title: 'Add QA handoff report with diff-specific manual checklist'
slug: 'add-qa-handoff-report-with-diff-specific-manual-checklist'
type: 'feature'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
---

# Add QA handoff report with diff-specific manual checklist

## Summary

Change the final output of a completed task from "Done! Tests pass." into a
structured report: what changed, what evidence shows it works, what's
unverified, and a concrete, diff-specific manual checklist for the human to
review — instead of a generic "test the feature" reminder.

## Context

This is the user-facing payoff of Tasks 002/003: once the toolkit tracks a
verification record and runs a diff-driven gate, that information should
reach the human in a form that's actually useful for someone (per the
motivating conversation) who is "really bad at QA and often miss[es]
nuances." The checklist has to be specific enough to have plausibly caught
the source conversation's animation bug — "test the Accordion" isn't
sufficient; "open/close it slowly and rapidly; inspect the indicator's
center of rotation; check long content" is the target shape.

Depends on Task 003 (needs the verification record to report from).

## Requirements

- [ ] Define the report format: sections for automated verification (what
      passed), behavior covered, additional behavior introduced beyond the
      request, temporary/scaffolding test disposition (kept/promoted/
      removed), manual review checklist, and residual uncertainty.
- [ ] Manual checklist items must be generated from the actual diff and
      verification record, not generic boilerplate — each item should
      reference the specific surface that couldn't be automatically
      verified.
- [ ] Wire this into `orchestrate-task`/`execute-task`'s completion step
      (after Task 003's gate, before the human approval step described in
      the `task` skill).
- [ ] Run against the same benchmark task used in Task 003 (and ideally one
      more): does the generated checklist read as something you'd actually
      follow? Is it short enough to not become the thing you skip? Compare
      length/specificity against what you'd have written yourself for that
      task.
- [ ] Update the `task`/`commit-task` skills' documentation to reference this
      report where they currently describe summarizing work for approval.

## Approach

- Reuse the report structure sketched in the source conversation almost
  directly as a starting template (Automated / Behavior covered / Additional
  behavior introduced / Temporary verification / Manual review recommended /
  Residual uncertainty) and adapt section names if they don't fit this
  toolkit's voice.
- This is presentation on top of Task 003's verification record — avoid
  duplicating logic; if the record doesn't have enough structure to generate
  a good report, that's feedback for Task 003, not a reason to build a
  second data model here.

## Sub Tasks

Not expected to need subtasks.

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
