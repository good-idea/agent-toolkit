---
id: "005"
title: "Create configurable cross-project audit skill"
slug: "create-configurable-cross-project-audit-skill"
type: "feature"
status: "open"
estimate: null
milestone: null
created: "2026-09-17"
updated: "2026-09-17"
scope: "audit-toolkit"
---

# Create configurable cross-project audit skill

## Summary

Create a reusable agent skill that audits shared agent tooling across one or more specified repositories and produces a drift report with a canonicalization and configuration recommendation.

## Context

The audit of `agent-toolkit`, Meljac, and Field Kit found independently copied and evolved task, worktree, and skill tooling. The report needs to distinguish reusable canonical behavior from repository-specific configuration, without treating application code or integrations as generic tooling.

## Requirements

- [ ] Provide a discoverable skill with a clear trigger description for cross-project tooling audits.
- [ ] Accept an explicit canonical repository and one or more consumer repositories as input; do not assume fixed paths or repository names.
- [ ] Direct the audit to cover agent guidance, skills, task conventions/scripts, worktree scripts, package commands, and agent-tool configuration while excluding generated dependencies, build output, and application-specific scripts by default.
- [ ] Require evidence-backed reporting that inventories capabilities, identifies meaningful behavioral drift, separates canonical from consumer-local ownership, and lists configurable values with their current consumer values.
- [ ] Include a recommended rollout/migration plan and call out unsafe or destructive behavior separately from ordinary differences.
- [ ] Define when to use direct tools versus read-only subagents, and require verification of subagent claims before presenting results.
- [ ] Document scope boundaries and how callers can include additional tooling areas or opt into application-specific audit coverage.

## Approach

Implement the skill as a self-contained Markdown workflow under the canonical skills directory. It should provide a repeatable report structure and a configuration-extraction rubric, while leaving implementation decisions and changes for a separate approved task.

## Subtasks

No subtasks are defined yet. Decompose before implementation only if the human-set estimate requires it.

---

## Postmortem

<!-- Run `/session` to get session information including models used and total cost -->

**Models:**

**Cost:**

**Learnings:**

<!-- If an LLM was used, review the session(s) associated with this worktree. Briefly assess their effectiveness, including what went wrong, how the work was steered back on track, and lessons for future workflows. Provide your notes as a bullet list. -->
