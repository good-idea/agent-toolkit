---
name: select-model
description: >
  Required before every sub-agent launch or model switch, including when
  the user explicitly requests delegation. Read this skill before calling
  subagent: resolve available models, select the minimum-cost capable model,
  obtain any required approval, and explicitly set the model argument.
  Never rely on implicit or inherited model defaults.
---

# Select Model

Use this skill before spawning a sub-agent or switching models for a new phase of work. Choose the minimum-cost model with the capability the work requires.

## Model tiers

Model IDs and lineups change frequently. Never hardcode or assume an ID — always resolve the current scoped list first.

1. Call the `list_available_models` tool (discover it through tool search if necessary) to get the live scoped, authenticated IDs (`provider/model-id`). `/list-available-models` is the human-facing equivalent; `ctx.scopedModels` is an extension API, not agent-accessible state. If the tool is unavailable or returns an empty list, stop and ask the user. Never substitute the full registry, CLI model listing, or CodeMode's `models.getAvailableOfType("chat")`: authenticated does not mean scoped.
2. Group the results by provider prefix (e.g. `claude-bridge/...`, `openai-codex/...`).
3. Within each provider group, rank the models from cheapest/lightest to most expensive/capable. Use whatever signal is available — known naming conventions (e.g. haiku < sonnet < opus < fable for Claude; mini/luna < sol/terra < astra for Codex), or relative cost/context-window data from the model registry if names are unfamiliar. When genuinely unsure how two models in the same family rank, ask the user rather than guessing.
4. Map the ranked positions to tiers:

| Tier           | Position within provider group                                            | Best for                                                                                |
| -------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Mega**       | Most expensive/capable, only if a distinct top tier exists above flagship | Exceptional complexity, judgment, or large-scope planning when flagship is insufficient |
| **Flagship**   | Second-highest                                                            | Architecture, ambiguous requirements, critical synthesis and review                     |
| **Balanced**   | Middle                                                                    | Most implementation, analysis, and moderate-complexity agent work                       |
| **Fast/cheap** | Cheapest/lightest                                                         | Lookups, structured extraction, repetitive work, and bounded automation                 |

Prefer the same provider family as the calling model unless the user requests a provider or the current family lacks the required tier. Only use IDs present in the live `list_available_models` tool output — never substitute a remembered or guessed ID. Recheck immediately before dispatch, including retries and resumes, and pass the exact full ID explicitly. Do not use fuzzy names. If an agent configuration locks a different model, do not launch it; ask the user to change the configuration. The separate `subagent-model-guard` extension checks requested IDs, but cannot guarantee what a third-party extension selects internally.

### Provider fallback on failure

If a sub-agent invocation fails due to a provider error, outage, or subscription/usage rate limit, retry once with the equivalent tier from a different provider family in the scoped list (e.g. swap `claude-bridge` for `openai-codex`) before giving up. Report which provider ultimately served the request. If no other provider offers that tier, report the failure rather than silently downgrading tiers.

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

| Scenario                                   | `thinking` value  |
| ------------------------------------------ | ----------------- |
| Routine work                               | `off` or omit     |
| Implementation with non-trivial logic      | `low` or `medium` |
| Architecture or complex synthesis          | `high`            |
| Subtle correctness debugging               | `high`            |
| Exceptional complexity after user approval | `xhigh`           |

## Practical rules

- **Stay in the provider family.** Match the calling model's provider unless instructed otherwise or that family lacks the required tier.
- **Never upgrade unnecessarily.** Cost compounds across sub-agents.
- **Match the model to output complexity, not input size.** A large lookup can still be Fast/cheap work.
- **Escalate within a task, not upfront.** Start at Balanced for implementation and escalate only when concrete difficulty requires it.
- **Default to Balanced** when requirements do not clearly indicate another tier.
- **Record the choice.** When orchestrating, identify the selected model and why its tier fits the assigned role.
- **Fail over across providers, not tiers.** On provider errors or rate limits, switch provider family before dropping to a lower tier.

## Permission rule

Ask the user before using a **Mega** or **Flagship** model or `xhigh` thinking. Approval for one assignment does not imply blanket approval for unrelated heavy usage.
