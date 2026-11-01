---
id: '014'
title: 'Benchmark CodeMode context and cost savings'
slug: 'benchmark-codemode-context-savings'
type: 'research'
status: 'open'
estimate: null
milestone: null
created: '2026-10-01'
updated: '2026-10-01'
---

# Benchmark CodeMode context and cost savings

## Summary

CodeMode (`codemode.mode: "only"` is now enabled in this project's `.pi/settings.json`) lets the model write JavaScript that calls tools, runs classifier models (e.g. TypeSafe's Jev via `models.classify()`), and filters results in a sandbox before anything reaches the model's context. Build a small benchmark that runs the same representative tasks with CodeMode on vs. off and measures whether it actually reduces tokens, cost, round-trips, or wall time — rather than assuming it does.

## Context

Enabling CodeMode is free; the actual value is unproven. `docs/codemode.md` in the `pi-coding-agent` package describes the mechanism (QuickJS sandbox, `tools.*`, `models.classify`/`generateImages`, `store`/`load`). Pi already records per-session metrics in `~/.pi/agent/usage-data/session-meta/<id>.json` (`input_tokens`, `output_tokens`, `total_cost`, `tool_counts`, `duration_minutes`, `tool_errors`), and `@observal/pi-insights` can aggregate those into a report. This task is to use that existing instrumentation to get real numbers instead of going on vibes.

## Requirements

- [ ] Define 3-5 representative task scenarios that stress different CodeMode capabilities:
  - Reading/searching many files and summarizing only the relevant parts (tests raw tool-output filtering).
  - Fanning out 5+ independent tool or MCP calls in parallel (tests round-trip reduction).
  - Classifying/triaging many short text items (tests `models.classify()` with Jev replacing model reasoning).
- [ ] For each scenario, run it twice in otherwise-identical sessions: once with CodeMode disabled (plain tool calls) and once with `codemode.mode: "only"` enabled.
- [ ] Capture, per run: `input_tokens`, `output_tokens`, `total_cost`, `tool_counts`, `duration_minutes`, `tool_errors` from `session-meta`.
- [ ] Produce a comparison summary (table or short report) showing the delta per scenario, and an overall verdict on whether CodeMode is worth keeping on for this project.
- [ ] Record the benchmark scripts/prompts used so the comparison is reproducible later (e.g. after a Pi or model upgrade).

## Approach

- Keep the benchmark lightweight — a markdown table of results plus the raw prompts/scripts used, not a full test framework.
- Reuse existing instrumentation (`session-meta`, `pi-insights`) rather than building new telemetry.
- Where a task scenario benefits from `models.classify()`, confirm the classifier result actually matches what a model-judgment pass would have produced, so cost savings aren't measured against a lower-quality baseline.
- Note that `codemode.mode: "only"` hides direct tool calls from the model, which is necessary for a clean on/off comparison; switching back to `"on"` (or removing the setting) is the "off" condition.

## Subtasks

None expected; this is a small, single-pass research task.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
