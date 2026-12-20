# Skills

Shared skills live in `skills/` or alongside the package that owns them. Reserve `.agents/skills/` for instructions used only when working on this repository. It can be absent. For placement and setup of skills and other resources, see the [canonical layout guide](../CONTRIBUTING.md#resource-and-project-layout).

## Available skills

- [task](../skills/task/SKILL.md): create and maintain task records and coordinate the task lifecycle.
- [plan-task](../skills/plan-task/SKILL.md): agree on scope, verification, and commit timing.
- [execute-task](../skills/execute-task/SKILL.md): implement a task or route larger work to orchestration.
- [orchestrate](../skills/orchestrate/SKILL.md): coordinate multiple agents and synthesize their work.
- [session-tracker](../packages/session-tracker/skills/session-tracker/SKILL.md): recover tracked patches as primary orchestrator or handle explicit tracker status and commands.
- [select-model](../packages/select-model/skills/select-model/SKILL.md): choose an approved model for delegated work.
- [request-agent-review](../skills/request-agent-review/SKILL.md): have the agent inspect code and PR claims without changing the branch.
- [request-user-review](../skills/request-user-review/SKILL.md): open a Lumiere review (working tree by default) with the implementing worker, discuss threads (`@orchestrator`, `@both`), or retrieve feedback.
- [writing-for-agents](../skills/writing-for-agents/SKILL.md): write or audit agent instructions.
- [writing-good-tests](../skills/writing-good-tests/SKILL.md): design tests, assertions, and test doubles.
- [shareable-pi-config](../skills/shareable-pi-config/SKILL.md): choose where to maintain shared Pi resources.
- [interview-me](../skills/interview-me/SKILL.md): guide a reflective interview.
- [how-i-built-it](../skills/how-i-built-it/SKILL.md): turn Pi sessions into material for a blog post.

## Typical flow

```
task skill          → create and manage tasks; verify and close with human approval
plan-task skill     → agree on scope and commit timing
execute-task skill  → implement (or route to orchestrate for large work)
```

Invoke `execute-task` explicitly when starting implementation, including in a manually created Git worktree. Planning precedes the execution route; plan approval does not authorize commits.

## Adding a skill

For authoring guidance and read-only audits, see [writing-for-agents](WRITING-FOR-AGENTS.md).

Create `skills/<name>/SKILL.md` for a standalone shared skill, or `packages/<package>/skills/<name>/SKILL.md` for a package-owned skill, with a YAML front matter block:

```yaml
---
name: skill-name
description: >
  One or two sentences describing when to use this skill.
---
```

Skills cross-reference each other using relative paths (e.g. `../task/SKILL.md`). Keep skills focused on a single workflow phase.

## Agent tool configuration

Pi reads the root [package manifest](../package.json) from the checkout registered in `~/.pi/agent/settings.json` → `packages`. Register the toolkit once with `pi install .` from the checkout you keep on main. A local package follows that directory’s current files, not a Git branch name. Test experimental extensions separately rather than pointing the whole installation at a worktree.

New `skills/<name>/SKILL.md` files need no personal settings changes. Run `/reload` or start a fresh session and check `/skill:<name>` outside this repository. Discovery advertises the description; the full instructions load on demand. For a new package-owned skill directory, follow [Pi package registration](../CONTRIBUTING.md#pi-package-registration).

The session tracker normally loads as a native Pi extension with the toolkit: its deferred `tracker` namespace is discoverable with CodeMode `api("tracker")`, with six tools: `tracker_status`, `tracker_init`, `tracker_thread`, `tracker_patch`, `tracker_focus` and `tracker_review`. Humans can use `/tracker` (status by default), `/tracker guide` and `/tracker --help`. Its footer counts patches by status, excluding parked patches; it does not summarize focus. The CLI shares the current-session data; the skill documents the CLI fallback when the extension is unavailable. See the [disposable cross-worktree test](tasks/019-build-the-session-tracker-mvp/CROSS-WORKTREE.md) for native and skills-only trials.

For other agents, configure `skills/` as a shared skill directory. For example, a repository-local `.claude/skills` symlink can target `../skills`.
