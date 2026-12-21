---
id: "017"
title: "Allow agents to propose goals with approval and loop safeguards"
slug: "allow-agents-to-propose-goals-with-approval-and-loop-safeguards"
type: "enhancement"
status: "open"
estimate: null
milestone: null
created: "2026-12-16"
updated: "2026-12-16"
scope: "goal"
---

# Allow agents to propose goals with approval and loop safeguards

## Summary

Let an agent propose starting goal check-ins while ensuring the human remains in control and an agent cannot create an unbounded continuation loop.

## Context

[`extensions/goal.ts`](../../../extensions/goal.ts) currently lets a human start a bounded run with `/goal start`, captures the initiating prompt, and inserts check-ins before settlement. The agent can stop check-ins with `goal_stop`, but cannot initiate them. Check-ins stop on the limit, a stop request, or an unsuccessful settlement. Agent initiation needs to work during an already-running turn, unlike the current idle-only command.

## Requirements

- [ ] Provide an agent-facing way to propose a goal and a finite check-in budget, with enough information for the human to understand what would be continued and why.
- [ ] Require explicit human approval before an agent-proposed goal becomes active; denial, dismissal, unavailable UI, and errors must fail closed. Do not treat an agent tool call or silence as approval.
- [ ] Prevent proposals from silently replacing an active goal or automatically rearming an exhausted or stopped goal. A new agent-proposed run requires fresh approval.
- [ ] Bound continuation with a validated finite budget and consider an appropriate hard ceiling; preserve a clear stop mechanism and stop on completion, blocking, interruption, or failure as appropriate.
- [ ] Preserve the existing human `/goal` workflow and make activation, rejection, status, and the remaining budget understandable to both user and agent.
- [ ] Test approval and rejection paths, unavailable interaction, invalid budgets, active-goal conflicts, exhaustion and repeat proposals, stop/interruption behavior, and compatibility with the existing command.
- [ ] Document the agent-facing workflow and safeguards; run relevant tests and repository checks.

## Design questions

Agree with the human on the approval UX and scope before implementation: confirm each proposal interactively, or use another explicit, bounded authorization? Decide how to handle headless sessions, a reasonable maximum budget, and how repeated rejected proposals are prevented from becoming approval spam. Consider whether approval applies only to one exact goal and budget, and how later user corrections and cancellation affect it. Do not infer blanket permission from a prior approval.

Inspect the Pi extension APIs and existing tests before choosing how an approved proposal attaches to the current run. Keep the first version focused on safe initiation rather than a general autonomous task scheduler.
