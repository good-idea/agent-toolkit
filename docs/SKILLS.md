# Skills

Shared skills live in `packages/pi-cli/<capability>/skills/`. Reserve `.agents/skills/` for instructions used only when working on this repository. It can be absent. See the [canonical layout guide](../CONTRIBUTING.md#resource-and-project-layout).

See the [package catalog](../README.md#package-catalog) for available capabilities.

## Typical flow

Start with the active checkout's `AGENTS.md` and `docs/TASKS.md` when present.
The `task` skill follows project tooling and lifecycle rules, with bundled
defaults for projects without their own workflow. Collaborators don't need
personal skills to follow a repository's instructions.

Use checkout planning, implementation and review procedures first. Personal skills
provide missing steps and coordination, not a second lifecycle. Use `plan-task` for uncovered decisions. Reuse approved scope and permissions;
plan approval alone doesn't authorize commits. Use `execute-task` for direct
or sequential implementation and `orchestrate` when coordinating workers.
An active session tracker still covers direct follow-ups.

## Adding a skill

For authoring guidance and read-only audits, see [writing-for-agents](../packages/pi-cli/writing-for-agents/docs/WRITING-FOR-AGENTS.md).

Create `packages/pi-cli/<capability>/skills/<name>/SKILL.md` with a YAML front matter block:

```yaml
---
name: skill-name
description: >
  One or two sentences describing when to use this skill.
---
```

Skills cross-reference each other using paths relative to their own location. Keep skills focused on a single workflow phase.

## Agent tool configuration

Pi reads the root [package manifest](../package.json) from the checkout registered in `~/.pi/agent/settings.json` → `packages`. Register the toolkit once with `pi install .` from the checkout you keep on main. A local package follows that directory’s current files, not a Git branch name. Test experimental extensions separately rather than pointing the whole installation at a worktree.

New package-owned skills need no personal settings changes after their package manifest is registered. Run `/reload` or start a fresh session and check `/skill:<name>` outside this repository. Discovery advertises the description; the full instructions load on demand. For a new package-owned skill directory, follow [Pi package registration](../CONTRIBUTING.md#pi-package-registration).

The session tracker normally loads as a native Pi extension with the toolkit: its deferred `tracker` namespace is discoverable with CodeMode `api("tracker")`, with six tools: `tracker_status`, `tracker_init`, `tracker_thread`, `tracker_work_item`, `tracker_focus` and `tracker_review`. Humans can use `/tracker` (status by default), `/tracker guide` and `/tracker --help`. Its footer counts work items by status, excluding parked work items; it does not summarize focus. The CLI shares the current-session data; the skill documents the CLI fallback when the extension is unavailable. See the [disposable cross-worktree test](tasks/019-build-the-session-tracker-mvp/CROSS-WORKTREE.md) for native and skills-only trials.

For other agents, configure the appropriate package skill directories explicitly; there is no shared root `skills/` directory.
