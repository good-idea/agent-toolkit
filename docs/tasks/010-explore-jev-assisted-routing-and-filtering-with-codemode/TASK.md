---
id: "010"
title: "Explore Jev-assisted routing and filtering with CodeMode"
slug: "explore-jev-assisted-routing-and-filtering-with-codemode"
type: "research"
status: "open"
estimate: null
milestone: null
created: "2026-10-01"
updated: "2026-10-01"
scope: null
---

# Explore Jev-assisted routing and filtering with CodeMode

## Summary

Try TypeSafe's Jev through Pi's CodeMode as advisory decision support, then as a semantic filter. Keep the work small, observable, and reversible: reusable prompts and a markdown observation log, not a new orchestration framework.

## Context

The user has a TypeSafe API key and wants to understand whether classifiers and lightweight scripted processes can enhance or replace some sub-agent work. CodeMode executes tool calls and classifier calls; Jev answers bounded questions; sub-agents perform open-ended investigation; workflows define repeatable process and safeguards. These are complementary layers, not interchangeable tools.

(task removed) covers broader CodeMode comparisons. This task focuses on learning where Jev helps before automating routing or building abstractions.

## Requirements

- [ ] Document private authentication via `TYPESAFE_API_KEY`, discover authenticated classifier models, and perform a synthetic-data smoke test. Never put credentials in project files or transcripts.
- [ ] Save a reusable shadow-routing prompt with explicit `lookup`, `investigate`, and `implement` criteria. Record the main agent's independent decision before exposing Jev's answer; Jev must not dispatch agents or change the chosen route.
- [ ] Collect 10–20 request observations, recording Jev's decision/probabilities, the main agent's decision, the human verdict, failures, usage, and elapsed time. If fewer cases are collected, disclose the coverage and avoid broad conclusions.
- [ ] Try one semantic-filtering scenario over non-sensitive or synthetic issue descriptions or search results. Show all candidates alongside selections initially and record missed relevant items against human labels.
- [ ] Produce a short findings note: useful cases, disagreements, failure modes, and whether to keep using an ad hoc prompt, extract a small skill, or stop. Do not build a skill until repeated use demonstrates its value and the user approves.
- [ ] Record actual provider cost when available; distinguish unavailable pricing from free usage. Pi may display zero cost for direct `typesafe/jev-latest` because it lacks a catalog price.

## Approach

1. Read the installed Pi `docs/codemode.md` and `docs/models.md`; verify behavior against the installed version.
2. Use `models.getAvailableOfType("classifier", "typesafe")` and `models.classify()` inside CodeMode. Check `stopReason` and `errorMessage`; do not silently treat failures as decisions.
3. Store only prompts, non-sensitive examples, and observations under this task directory. Record the provider/model ID and rubric so results can be revisited; note that `jev-latest` can change.
4. Prefer deterministic filtering for exact matches. Test Jev only for semantic distinctions, and treat probabilities as estimates rather than calibrated guarantees.
5. Keep routing advisory and filtering visible throughout this exploration. Any later automatic dispatch or hidden filtering needs a separate explicit decision.

### Out of scope

No provider extension, automatic routing, new workflow engine, automatic sub-agent spawning, or changes to global agent behavior. Classifiers must not act as approval gates or substitutes for tests. No paid experiment runs without the user's go-ahead.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
