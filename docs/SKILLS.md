# Skills

Agent skills live in `.agents/skills/`. Each skill is a `SKILL.md` file that agents read to learn how to perform a specific type of work. Skills are self-contained: they describe a workflow, not a tool.

## Available skills

| Skill                  | File                                                 | Description                                                                                                                                          |
| ---------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `task`                 | `.agents/skills/task/SKILL.md`                       | Task lifecycle: create, update, validate, list. The starting point for any task work.                                                                |
| `plan-task`            | `.agents/skills/plan-task/SKILL.md`                  | Agrees on scope, direction, slices, verification, and commit timing before choosing execution or orchestration.                                      |
| `execute-task`         | `.agents/skills/execute-task/SKILL.md`               | Plans and implements directly, or routes large work to `orchestrate`.                                                                                |
| `orchestrate`          | `.agents/skills/orchestrate/SKILL.md`                | For large or parallel work, including tasks with a human-set estimate ≥ 8 or 3+ independent subtasks. Dispatches sub-agents and synthesizes results. |
| `close-task`           | `.agents/skills/close-task/SKILL.md`                 | Closes the entire task after human approval; not for ordinary or intermediate commits.                                                               |
| `request-local-review` | `.agents/skills/request-local-review/SKILL.md`       | Opens a single slice commit in a fresh background Tuicr window for human approval before merging.                                                    |
| `select-model`         | `packages/select-model/skills/select-model/SKILL.md` | Chooses an approved scoped model at the fast, balanced, flagship, or mega tier.                                                                      |
| `interview-me`         | `.agents/skills/interview-me/SKILL.md`               | Facilitates a reflective one-question-at-a-time interview.                                                                                           |

## Typical flow

```
task skill          → create task, understand lifecycle
plan-task skill     → agree on scope and commit timing
execute-task skill  → implement (or route to orchestrate for large work)
close-task skill    → with human approval, verify and mark the full task completed
```

Invoke `execute-task` explicitly when starting implementation, including in a manually created Git worktree. Planning precedes the execution route; plan approval does not authorize commits.

## Adding a skill

For authoring guidance and read-only audits, see [writing-for-agents](WRITING-FOR-AGENTS.md).

Create `.agents/skills/<name>/SKILL.md` with a YAML front matter block:

```yaml
---
name: skill-name
description: >
  One or two sentences describing when to use this skill.
---
```

Skills cross-reference each other using relative paths (e.g. `../task/SKILL.md`). Keep skills focused on a single workflow phase.

## Agent tool configuration

By default, skills live in `.agents/skills/`. Configure your agent tool to read from that path:

- **Pi**: `.agents/skills/` is discovered automatically. Use `.pi/skills/` as the project-local alternative when you need Pi-specific skills.
- **Claude Code**: symlink `.claude/skills` → `.agents/skills`
- **Other tools**: consult your tool's documentation for skill/context directory configuration
