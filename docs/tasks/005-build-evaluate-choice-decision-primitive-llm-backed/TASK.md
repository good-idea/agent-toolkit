---
id: '005'
title: 'Build evaluate_choice decision primitive (LLM-backed)'
slug: 'build-evaluate-choice-decision-primitive-llm-backed'
type: 'feature'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
---

# Build evaluate_choice decision primitive (LLM-backed)

## Summary

Build a general-purpose `evaluate_choice` tool — bounded decision-making from
supplied evidence and a fixed set of choices — backed by an ordinary LLM call
for now (a "System One Adapter" pattern), plus the skill contract that
teaches agents when and how to use it: gather evidence and frame choices,
never make or smuggle in the judgment itself.

## Context

From the source conversation: many agent decisions (which layer should
implement a requirement, which hypothesis best explains a bug, which test
strategy fits) are actually classification problems wearing a chat costume.
TypeSafe's Jev is one possible backend for this pattern (arbitrary state in,
constrained typed decision out), but the pattern itself — separating
_investigation and framing_ (LLM) from _bounded judgment_ (a dedicated call)
— is valuable independent of which model answers the question. This task
builds the tool and skill contract with a plain LLM call as the backend;
Task 006 builds one concrete predefined tool on top of it; a future task
swaps the backend to Jev if/when access exists.

## Requirements

- [ ] Implement `evaluate_choice({ question, choices, evidence })` (or
      equivalent) as a callable tool: given a specific decision question, an
      explicit set of choices (including a `none_of_the_above` escape hatch
      when choices were LLM-generated rather than fixed), and structured
      evidence (observations, not conclusions), returns a selected choice
      plus a confidence/probability signal.
  - Backend for this task: an ordinary model call constrained to emit one of
    the given choices (structured output / tool-call constrained decoding),
    not a system that could plausibly hallucinate outside the choice set.
- [ ] Write the skill contract instructing agents:
  - use `evaluate_choice` for consequential decisions with explicit options,
    evaluable from gatherable evidence, where the agent hasn't already
    decided the answer
  - do not use it for open-ended generation, trivial/deterministic choices,
    or choices requiring further investigation to even state
  - separate "what is true?" (investigate directly) from "given what we
    know, which option?" (route to `evaluate_choice`)
  - supply evidence as observations, not framed conclusions (avoid a
    `state` blob that already contains the agent's preferred answer)
- [ ] Evaluate failure modes explicitly against 1–2 Task 001 benchmark
      scenarios that plausibly involve a real bounded decision: does the
      agent underuse it (reasons through decisions inline instead)? Overuse
      it (routes trivial choices through it, adding latency/cost for no
      benefit)? Contaminate evidence with its own conclusion? Record
      examples of each if found.
- [ ] Compare token/cost/latency overhead of routing a decision through this
      tool vs. inline LLM reasoning, on the same scenario.

## Approach

- Model the tool's shape closely on TypeSafe's documented API (`state` +
  `questions`/`choices`) so a future backend swap (Task in a later
  milestone) doesn't require reshaping call sites — but implement the
  current backend with a normal model call under the hood.
- Keep the skill instruction close to the source conversation's framing
  (EXPLORE → FRAME → DECIDE → ACT; "the agent owns investigation and
  framing, evaluate_choice owns bounded judgment") rather than inventing new
  vocabulary.
- This task is the primitive only. Do not build `select_subagent_model` or
  other predefined tools here — that's Task 006, deliberately kept separate
  so this task's evaluation isn't muddied by a specific use case.

## Sub Tasks

Not expected to need subtasks.

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
