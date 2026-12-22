# Skill design

## Decide what deserves a skill

Give a workflow its own skill when someone would ask for it independently. If the reader only needs a template during one step, link it from that step. If several skills share a rule, point them to the same authority.

## Design for discovery

In Pi, the model normally sees a skill’s name, description, and path before its body. Test the description in isolation alongside neighboring descriptions. Can a reader tell which skill to load, or in which order to use both?

- Match the lowercase, hyphenated directory name in the YAML `name`. Supply a nonempty `description` stating the work and the situations that call for it.
- Use the vocabulary of real requests. Cover distinct cases, not every synonym. Add a boundary when a neighboring skill could plausibly fire instead.
- Use `disable-model-invocation: true` only for deliberate manual entry via `/skill:name`. This trades automatic discovery for a command the user must remember. It is not an authorization mechanism.

Example: “Manage releases” leaves the reader guessing whether to publish. “Draft release notes from merged changes. Use for a changelog or release summary; publishing is separate.” gives the reader a decision.

## Check the handoffs

Resolve bundled links relative to the skill directory. Name any prerequisite outside the bundle. Check that each handoff tells the next reader what is already settled, what remains to do, and where to stop. Avoid circular instructions that send the reader back to an earlier decision.

When adapting a successful session, try the procedure on a second example. Replace incidental paths, names, and one-off decisions with inputs; retain constraints that apply to the whole class of work.
