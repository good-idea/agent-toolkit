---
name: close-task
description: >
  Closes an entire implemented task after human approval: checks readiness,
  accounts for implementation commits, and marks it completed. Not for ordinary
  commits or intermediate slices.
---

# Close Task

Use this skill only for full task closure after human approval. Verify the implementation, account for its commits, and mark the task completed as ready for a PR. **Do not run it without explicit human approval.** It is not for ordinary Git commits or intermediate slices. A completed task is not necessarily merged.

## Related skills

- [`task`](../task/SKILL.md) — canonical task rules, status values, and PR workflow
- [`execute-task`](../execute-task/SKILL.md) — direct implementation
- [`orchestrate`](../orchestrate/SKILL.md) — orchestrated implementation

## 1. Read the task

```text
read docs/tasks/<NNN-name>/TASK.md
```

Confirm the number, title, current status, requirements, and subtasks.

## 2. Summarize changed files

```bash
git status --short
git diff --name-only HEAD
# Also inspect implementation commits and their diffs against the task's base.
```

Review existing implementation commits as well as uncommitted work. Group source, content/data, tests, and documentation/task-file changes. Surface unexpected files before proceeding.

## 3. Run standard checks

```bash
pnpm type-check
pnpm lint
pnpm test
```

If any check fails, report it and do not commit until it is resolved or the user directs otherwise.

## 4. Get session information

Run:

```text
/session
```

Use the actual model information when filling in `## Postmortem`. The postmortem is task-document body content, not YAML frontmatter.

## 5. Present for approval

Show the user:

1. Changed-files summary
2. Results of every standard check
3. Existing commits and any proposed remaining slice commits
4. Outstanding items or limitations

Obtain explicit human approval that the full task is ready for a PR before marking it completed. Follow the agreed commit timing; plan approval alone is not commit authorization.

## 6. Commit any remaining approved slices

Use Conventional Commits with the task number:

```text
<type>: <short description> (#NNN)

<optional body: what changed and why, key decisions>
```

Keep the subject at 72 characters or fewer and write the body in imperative mood. Choose `feat`, `fix`, `refactor`, `style`, `test`, `docs`, `chore`, or `agent` as appropriate.

Preserve existing implementation commits; do not squash them or create a giant final commit. If approved slices remain uncommitted, verify and stage only their intended paths, review the staged diff, and commit them according to the agreed policy. Do not include unrelated changes. If all implementation is already committed, do not create an empty implementation commit.

If working on a worktree branch, check mergeability manually:

```bash
git fetch origin main
git merge-tree --write-tree origin/main HEAD
```

A non-zero result means the branch cannot cleanly merge into `main`; report and resolve conflicts before opening a PR. Do not use merge-base ancestry as a mergeability check.

## 7. Mark completed

After readiness approval and all implementation commits, update and validate the task:

```bash
pnpm task:update -- <NNN> --status=completed
pnpm task:validate -- <NNN>
```

If needed, add postmortem models and notes under `## Postmortem` in the body, then commit the task-document update:

```bash
git add docs/tasks/<NNN-name>/TASK.md
git commit -m "docs: mark task <NNN> completed"
```

## 8. Final report

Report the relevant commit hashes and messages, changed-file categories, check results, models from `/session`, and follow-up tasks or known issues. For a worktree, follow the manual preflight and PR workflow in the `task` skill, targeting `main`. Do not push, merge, or remove the worktree unless explicitly instructed.

## Rules

- Never mark `completed` without human approval.
- Never skip standard checks.
- Always run `pnpm task:validate -- <number>` after updating frontmatter.
- Keep postmortem content in the body, not frontmatter.
