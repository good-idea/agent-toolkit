# Writing for agents

Use [writing-for-agents](../.agents/skills/writing-for-agents/SKILL.md) to design instructions or to review them without making changes. It applies to the instructions themselves, not every task that happens to use a skill.

## Try a read-only review

In a fresh Pi session, use:

```text
/skill:writing-for-agents Dry run: audit the existing skills under .agents/skills/ and packages/*/skills/. Exclude writing-for-agents itself. Report findings and coverage only. Do not edit files or execute the workflows.
```

This tests the review procedure, not automatic discovery: the command explicitly loads the skill.

## Compare two drafts

Keep the original prompt, model, reasoning settings, and starting repository state the same. Use fresh sessions and keep the first draft out of the second agent’s view. Change only whether the authoring skill is available. Record whether the agent actually loaded it. If it did not, report that as a discovery result rather than attributing the draft to this guidance.

Before comparing, derive a few requests and expected outcomes from the original brief. Hide draft identities if practical. For each request, compare:

- **Discovery:** Would the description select the right workflow over a plausible neighbor?
- **Execution:** What would the agent do, and what evidence would show it finished?
- **Restraint:** Where would it stop if a prerequisite or permission were missing?

Note regressions as well as improvements. Compare how much material each path requires, not just total file length. A walkthrough predicts behavior; one pair of drafts does not establish reliability.

## Open questions

- Which repeated guardrails prevent mistakes when agents receive only part of a workflow?
- Does moving examples behind links reduce irrelevant reading without making important branches harder to discover?
- Which findings recur across fresh sessions or models often enough to justify a repeatable evaluation?

## Credit

Adapted from Matt Pocock’s [writing-for-agents](https://github.com/mattpocock/skills/tree/4cf254eb8ad1036500595515332f8b3030c25cce/skills/productivity/writing-for-agents) and [companion notes](https://github.com/mattpocock/skills/blob/4cf254eb8ad1036500595515332f8b3030c25cce/docs/productivity/writing-for-agents.md), used under the [MIT license](../.agents/skills/writing-for-agents/LICENSE). The guidance on discovery, conditional references, completion criteria, and pruning comes from that work. This adaptation adds a read-only review procedure and a comparison method for the toolkit.
