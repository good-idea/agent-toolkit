---
name: task
description: >
  Creates, coordinates, or implements tasks. Use when the user references
  a task file (e.g. @docs/tasks/NNN-name/TASK.md), or asks to execute,
  run, start, implement, plan, create, or work on a task.
---

# Task Workflow

**Companion skills:** Load each named skill below from its Pi-advertised absolute `SKILL.md` location, not from this project or a sibling package. If a required companion is not advertised, ask the user to install or enable it and reload Pi; stop the dependent step rather than guessing a path. Resolve bundled references relative to the loaded skill directory.

## Running commands

From the consuming project root, set `TASK_PACKAGE` to the absolute package root
(two directories above the directory containing the Pi-advertised `task/SKILL.md`). Keep that project as
the working directory; it needs `docs/tasks/`. Install package dependencies if
`$TASK_PACKAGE/node_modules/.bin/tsx` is missing. Before any update, ensure
`dprint` is on PATH and the project has a usable dprint configuration for
Markdown: update writes the task before formatting, so a formatter failure can
leave it modified. See the [CLI guide](../../docs/cli.md) for setup and all commands.
In the toolkit root only, the existing `pnpm task:*` shortcuts also work.

## Creating tasks

Before drafting or changing a task body, read the [task authoring guide](../../docs/TASKS.md). It is the canonical guidance for task sections, subtasks, and postmortems.

Use the task creation script to generate new tasks:

```bash
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/create-task.ts" "Task title here" [options]
```

Options:

- `--type` — `feature`, `bug`, `enhancement`, `chore`, `research`, `fix`, `docs`, `refactor`, or `test`
- `--status` — `open`, `in-progress`, `blocked`, `completed`, or `cancelled` (default: `open`)
- `--scope` — primary capability name, or `null` for unscoped work (see [CLI scope policy](../../docs/cli.md#scope))
- `--milestone` — milestone directory name
- `--id` — explicit task ID (normally auto-generated; avoid unless needed)

New tasks always begin with an estimate of `null` (unestimated). Estimates are set only by a human after task creation.

```bash
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/create-task.ts" "Add user authentication" --type=feature
```

Best practices:

- Prefer task scripts over manual edits.
- Create multiple top-level tasks sequentially; ID allocation is not concurrency-safe.
- Fill out the template with known information without doing unrequested research.
- Review similar tasks when useful, and ask the user about uncertain scope or requirements.
- After creating a task, use a commit such as `docs: add task NNN: short description` when asked to commit.

## Planning and execution

Use `plan-task` to agree on direction, reviewable slices, verification, and commit timing before choosing direct execution or orchestration. An existing TASK can record the agreed direction and broad slices; do not require a separate plan document. Planning approval alone does not authorize commits. Follow the completion guidance below only when closing the entire task, not for ordinary or intermediate commits.

## Updating tasks

- Always run `"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/validate-task.ts" <number>` after updating task frontmatter.
- Estimates are human-owned planning metadata. Agents must never assign or change them, even when suggesting one.
- A human may set an estimate with `"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/update-task.ts" <number> --estimate=<value>`. Valid values are `1`, `2`, `3`, `5`, `8`, `13`, `21`, or `null` to clear it.
- A task estimated `8` or higher must be decomposed into subtasks before full planning or execution.

## Completing a task

A task is `completed` when it meets its approved requirements, its changes are committed, relevant tests and checks have been run, and a human has explicitly approved it as ready for a PR. `completed` means **ready for PR**, not already merged.

For full task closure, review the task requirements, implementation changes and commits; run tests and checks relevant to the changes, and report results, failures, and outstanding items. Resolve failures or agree on their disposition with the user. Obtain explicit human approval before marking the task completed. Follow the agreed commit policy and do not include unrelated changes or create an empty implementation commit.

Update the status with `"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/update-task.ts" <number> --status=completed` and validate it with `"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/validate-task.ts" <number>`. Commit the task-document change when authorized. The postmortem, if included, belongs under `## Postmortem` in the task body, never in YAML frontmatter; use actual model information from `/session` when recording models.

## Wrap this worktree

When asked to wrap a worktree, work **inside that worktree directory** and use the manual workflow below. Do not push, merge, or remove the worktree unless explicitly instructed.

### 1. Review and obtain human approval

- Confirm the implementation is committed and run relevant tests and checks.
- Summarize changed files, validation results, and outstanding items for the user.
- Ask for explicit approval that the implementation is ready for a PR.

### 2. Record completion

After approval, update and validate the task, then commit the task-document change:

```bash
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/update-task.ts" <number> --status=completed
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/validate-task.ts" <number>
git add docs/tasks/<NNN-name>/TASK.md
git commit -m "docs: mark task <NNN> completed"
```

Record any postmortem content in the `## Postmortem` body before committing. Do not place it in frontmatter.

### 3. Run manual preflight

Confirm the task is completed and `git status --short` is empty, then check mergeability. Reuse relevant test and check results unless changes since those runs require rerunning them:

```bash
git status --short
git fetch origin main
git merge-tree --write-tree origin/main HEAD
```

Stop if the worktree is dirty, mergeability fails, or relevant checks fail. Report outstanding issues before proceeding. These checks do not push, create a PR, or merge into the current branch.

### 4. Write the PR description

Inspect the actual work; do not generate a description from commit logs alone:

- Read the task's `TASK.md` and relevant files under `docs/tasks/<NNN-slug>/`.
- Run `git diff origin/main...HEAD --stat` and review the diff.

Write a concise PR description covering the objective, key changes, reviewer notes, and follow-up work.

### 5. Push and open or update the PR (only if explicitly instructed)

```bash
git push -u origin "$(git branch --show-current)"

gh pr list --head "$(git branch --show-current)" --base main --json number,url

# If none exists, create one targeting main (use --body-file for multi-line descriptions)
gh pr create --base main --head "$(git branch --show-current)" \
  --title "<task title>" \
  --body-file <your-description.md>
```

Do not push or create or update a PR without explicit instruction. Report the PR URL when applicable. If a PR already exists, report it and update its description if instructed and the scope changed.

## Quick orientation

Tasks live under `docs/tasks/NNN-name/` with a `TASK.md` and an optional `subtasks/` directory. The template is at `../../templates/task/` relative to this skill.

### Status values

`open` · `in-progress` · `blocked` · `completed` · `cancelled`

When starting work on a task, mark it `in-progress`.

### Milestones

Milestones group related tasks under a shared goal. They live at `docs/milestones/NNN-name/MILESTONE.md`. To associate a task with a milestone, set `milestone` in its frontmatter to the milestone directory name (for example, `001-example-milestone`), or leave it `null`.

When a task's `milestone` is not `null`, read its milestone file before work begins. Use its goal, scope, and notes as additional context. If the file does not exist, note that and continue.
