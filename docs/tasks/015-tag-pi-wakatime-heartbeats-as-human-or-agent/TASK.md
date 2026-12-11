---
id: "015"
title: "Tag Pi WakaTime heartbeats as human or agent"
slug: "tag-pi-wakatime-heartbeats-as-human-or-agent"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-12-11"
updated: "2026-12-11"
---

# Tag Pi WakaTime heartbeats as human or agent

## Summary

Build a Pi WakaTime extension that distinguishes heartbeats representing human participation from heartbeats representing agent activity.

## Context

The existing `pi-wakatime` plugin records Pi lifecycle and tool activity, but its Pi sender and `coding`/`ai coding` categories do not establish whether a person is actively participating or an agent is working autonomously. The distinction is intended to support later analysis and potentially different billing treatment, without claiming that all Pi activity is agent-only.

## Requirements

- [ ] Provide a Pi extension that emits WakaTime heartbeats with a distinguishable human or agent classification while retaining the correct WakaTime project attribution.
- [ ] Support distinguishing a person's interactive Pi work from autonomous agent work; define how the classification is selected or overridden, without treating every Pi event as autonomous.
- [ ] Do not silently claim certainty where human participation cannot be established; define and document how ambiguous activity is handled.
- [ ] Verify that the chosen heartbeat identifier survives WakaTime ingestion and is distinguishable in the read API; document any limitations in WakaTime's own dashboard. Do not assume arbitrary category tags are supported.
- [ ] Handle concurrent sessions and mode changes without leaking one session's classification into another. Document how to avoid duplicate activity when replacing or running alongside the existing `pi-wakatime` extension.
- [ ] Include tests for classification, heartbeat construction, transitions, concurrency and error handling, plus installation and usage documentation.

## Scope and open questions

This task covers the Pi extension and its WakaTime heartbeat tagging only. Journal time-entry tools, billing logic, historical reclassification and a separate billing ledger are out of scope.

Investigate whether WakaTime preserves a suitable identifier (for example, the CLI's `--plugin` user-agent component) and whether its semantics are appropriate; its category list is fixed. Decide how users explicitly indicate autonomous work and how to represent activity that cannot be confidently classified. Verify behavior rather than assuming a particular encoding works.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
