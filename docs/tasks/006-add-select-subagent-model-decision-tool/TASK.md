---
id: '006'
title: 'Add select_subagent_model decision tool'
slug: 'add-select-subagent-model-decision-tool'
type: 'feature'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
---

# Add select_subagent_model decision tool

## Summary

Build `select_subagent_model`, a predefined decision tool on top of Task
005's `evaluate_choice` primitive, and use it to upgrade the existing
`select-model` skill's guidance from prose heuristics into a concrete,
evaluable routing decision.

## Context

Model selection is the source conversation's clearest example of a
recurring, well-scoped decision: given a subtask description and a
menu of available models (with their strengths documented, as this
toolkit's `select-model` skill already sketches), pick one — plus
secondary judgments like expected reasoning effort or duration. Today
`select-model` is prose guidance for an agent to reason through inline;
this task makes it a callable decision with a fixed answer space, so it
can be measured against your own routing choices.

Depends on Task 005 (`evaluate_choice`).

## Requirements

- [ ] Implement `select_subagent_model(evidence)` as a predefined tool: the
      calling agent gathers evidence about the subtask (files/modules
      involved, scope, test coverage, whether unfamiliar dependencies are
      involved, etc. — observations, not a difficulty label) and passes it
      in; the tool internally calls `evaluate_choice` with the fixed set of
      available models (sourced from the existing model list this toolkit
      already documents, e.g. `select-model`'s `SKILL.md`) plus secondary
      questions (reasoning effort, expected duration) where useful.
- [ ] Update the `select-model` skill so it instructs agents to gather
      evidence and call this tool rather than reason through model choice
      inline — including explicit "gather observations, not conclusions"
      guidance (a bad state description like "this is easy, use Haiku" vs. a
      good one listing concrete facts).
- [ ] Evaluate against Task 001 benchmark tasks: for each subtask spawned
      during a benchmark run, record what `select_subagent_model` chose vs.
      what you would have chosen yourself. Report agreement rate and look at
      disagreements to see if they're tool error or genuinely reasonable
      alternatives.
- [ ] Compare cost/latency of routing through this tool vs. the current
      prose-guided inline selection, and note whether model choices actually
      change (this only matters if it changes real outcomes, not just adds
      ceremony).

## Approach

- This is a thin wrapper around Task 005's primitive with one fixed,
  well-known choice set — do not re-derive `evaluate_choice`'s contract
  here.
- Reuse the model list/descriptions already in `select-model`'s SKILL.md as
  the source of truth for available choices, so updating that list doesn't
  require touching this tool's code.

## Sub Tasks

Not expected to need subtasks.

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
