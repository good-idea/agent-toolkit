---
id: '004'
title: 'Create postmortem skill for a living toolset'
slug: 'create-postmortem-skill-for-a-living-toolset'
type: 'feature'
status: 'open'
estimate: null
milestone: '001-verification-and-decision-tooling'
created: '2026-09-17'
updated: '2026-09-17'
scope: "postmortem"
---

# Create postmortem skill for a living toolset

## Summary

Formalize the existing "postmortem" ritual (currently informal, done ad hoc
when reflecting on a TASK) into a dedicated skill that reviews finished task
work for friction and misfires, and turns what it finds into concrete,
proposed diffs against this toolkit's own skills — filed as normal tasks, so
toolset changes go through the same workflow as everything else and close
the loop this milestone is built around.

## Context

You already do a version of this per-task via the `## Postmortem` section in
`TASK.md`. What's missing is a step that looks _across_ that raw material —
friction points, skills that were ignored or misfired, verification gaps
that survived, decisions that would have benefited from a decision tool —
and turns it into action instead of a paragraph nobody revisits. This task
does not depend on (task removed), Tasks 001–003, and (task removed) landing first; it only needs the existing
task workflow, and it's the mechanism by which everything else in this
milestone (and future toolkit work generally) keeps improving instead of
drifting.

## Requirements

- [ ] Create a `postmortem` skill, invoked after `close-task` (or
      explicitly) that:
  - reviews the just-completed task's `## Postmortem` notes, the actual
    diff, and (loosely) the session's own friction — places the agent
    deviated from a skill, ignored guidance, hit an ambiguity a skill
    should have resolved, or where verification (once Tasks 001–002 and (task removed) exist)
    caught or missed something notable
  - produces a short, structured observation: what happened, which
    skill/tool is implicated, and a concrete proposed change (not just "this
    was hard")
  - files each substantive observation as a normal task in this repo
    (`agent-toolkit`) via `pnpm task:create`, so toolset changes flow
    through the same review/estimate/execute/postmortem cycle as any other
    work — including, eventually, their own postmortems
- [ ] Decide and document where low-signal or exploratory observations go if
      they don't yet warrant a full task (e.g. a running notes file) versus
      what threshold promotes something straight to a filed task.
- [ ] Dogfood it: run the skill against at least 2–3 of this milestone's own
      completed tasks (001–003, whichever have landed) and evaluate the
      output — are the proposed diffs specific and actionable, or generic?
      Do they duplicate work already tracked elsewhere?
- [ ] Update the `task` skill's "Completing a task" section to reference
      when `postmortem` should run relative to `close-task`.

## Approach

- Keep this skill's own footprint small: it reads existing task artifacts
  (TASK.md, diff, session info) rather than inventing new tracking
  infrastructure. Reuse `pnpm task:create` as the only "backlog" mechanism
  unless dogfooding reveals a real need for something lighter-weight.
- Be explicit that this skill's job is to _propose_, not silently apply,
  changes to other skills — a human reviews and executes the filed task like
  any other.
- Consider whether this should eventually gate on (task removed) harness (i.e.
  a proposed skill change should ideally be checked against a benchmark
  re-run before being trusted) — note this as a follow-up rather than
  building it now if it adds significant scope.

## Sub Tasks

Not expected to need subtasks.

---

## Postmortem

**Models:** <!-- the models used in this session. Agents: use the /session-info command to get this. -->
**Notes:** <!-- What went well, what was tricky, approximations made, anything to improve next time -->
