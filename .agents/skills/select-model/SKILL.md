---
name: select-model
description: >
  A skill agents can use to pick the appropriate model for a particular piece
  of work. Covers cost/capability trade-offs, task complexity signals, and
  recommended defaults for common sub-agent roles.
---

# Select Model

Use this skill before spawning a sub-agent or switching models for a new phase of work. Choose the minimum-cost model with the capability the work requires.

## Model tiers

Use only these scoped model IDs. Prefer the same provider family as the calling model unless the user requests a provider or the current family lacks the required tier.

| Tier | Claude Bridge | OpenAI Codex | Best for |
|---|---|---|---|
| **Mega** | `claude-bridge/claude-fable-5` | `openai-codex/gpt-6-astra` | Exceptional complexity, judgment, or large-scope planning when flagship is insufficient |
| **Flagship** | `claude-bridge/claude-opus-5` | `openai-codex/gpt-5.6-sol` | Architecture, ambiguous requirements, critical synthesis and review |
| **Balanced** | `claude-bridge/claude-sonnet-5` | `openai-codex/gpt-5.6-terra` | Most implementation, analysis, and moderate-complexity agent work |
| **Fast/cheap** | `claude-bridge/claude-haiku-4-5` | `openai-codex/gpt-5.6-luna` | Lookups, structured extraction, repetitive work, and bounded automation |

Do not substitute stale aliases or provider-specific fallback models. If an ID is unavailable, report that rather than silently changing provider families.

## Decision guide

### Use **Fast/cheap** when the agent will:

- Read files and report structured findings without synthesis
- Run a simple command and return its output
- Perform repetitive mechanical work
- Drive browser automation loops
- Parse and extract data from a known format

### Use **Balanced** when the agent will:

- Write or refactor code
- Perform visual analysis
- Execute a multi-step subtask with moderate judgment
- Investigate an unfamiliar codebase area
- Orchestrate a small number of sequential steps

### Use **Flagship** when the agent will:

- Design or review architecture
- Resolve ambiguous requirements or conflicting constraints
- Perform final review of critical output
- Handle security, accessibility, or correctness-critical work
- Coordinate a task with a human-set estimate of 8 or greater

### Use **Mega** when:

- Flagship is demonstrably insufficient for the reasoning or context demands
- The work has unusually high stakes or breadth
- The user has approved the heavier model usage

## Thinking level

If the selected model supports extended thinking, set it explicitly:

| Scenario | `thinking` value |
|---|---|
| Routine work | `off` or omit |
| Implementation with non-trivial logic | `low` or `medium` |
| Architecture or complex synthesis | `high` |
| Subtle correctness debugging | `high` |
| Exceptional complexity after user approval | `xhigh` |

## Practical rules

- **Stay in the provider family.** Match the calling model's provider unless instructed otherwise or that family lacks the required tier.
- **Never upgrade unnecessarily.** Cost compounds across sub-agents.
- **Match the model to output complexity, not input size.** A large lookup can still be Fast/cheap work.
- **Escalate within a task, not upfront.** Start at Balanced for implementation and escalate only when concrete difficulty requires it.
- **Default to Balanced** when requirements do not clearly indicate another tier.
- **Record the choice.** When orchestrating, identify the selected model and why its tier fits the assigned role.

## Permission rule

Ask the user before using a **Mega** or **Flagship** model or `xhigh` thinking. Approval for one assignment does not imply blanket approval for unrelated heavy usage.
