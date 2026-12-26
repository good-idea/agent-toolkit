# Task scripts

From the consuming project root, set `TASK_PACKAGE` to the absolute path of the
installed task package: it is two directories above the directory containing the Pi-advertised
`task/SKILL.md`. Do not change directories to the package. The project needs
`docs/tasks/`; templates are bundled in the package. Node.js and the package's
runtime dependencies must be installed. For a local checkout Pi does not install
dependencies: install them in the checkout first. If the package-local `tsx`
binary is missing, stop and repair that installation.

Before **update**, ensure `dprint` is on PATH and the consuming project has a
working dprint configuration that formats Markdown. Update writes the task
before formatting; a formatter failure can leave the file modified. Verify the
configuration before running an update and inspect the file if formatting fails.

```bash
# Replace with the absolute package root derived from the advertised skill path.
TASK_PACKAGE="/absolute/path/to/task-package"
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/create-task.ts" "My task title" --type=feature
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/list-tasks.ts" --status=open,in-progress
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/update-task.ts" 001 --status=in-progress
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/validate-task.ts" 001
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/validate-all.ts"
"$TASK_PACKAGE/node_modules/.bin/tsx" "$TASK_PACKAGE/scripts/fix-order.ts"
```

In the toolkit root the existing shortcuts remain available:

Use `--` to forward positional arguments and flags through `pnpm`:

```bash
pnpm task:create -- "My task title" --type=feature
pnpm task:list -- --status=open,in-progress
pnpm task:update -- 001 --status=in-progress
pnpm task:validate -- 001
pnpm task:validate -- docs/tasks/001-my-task/TASK.md
pnpm task:validate-all
pnpm task:fix-order
```

The scripts also normalize one leading forwarded `--`, so the documented forms work consistently when `pnpm` passes that separator to Node. Prefer the forms above; without the separator, leading flags can be interpreted by `pnpm` rather than the task script.

## Frontmatter fields

| Field       | Type                | Description                                                                                     |
| ----------- | ------------------- | ----------------------------------------------------------------------------------------------- |
| `id`        | `"001"`             | Zero-padded 3-digit ID, auto-allocated by `task:create`                                         |
| `title`     | string              | Human-readable task title                                                                       |
| `slug`      | string              | URL-safe slug derived from the directory name                                                   |
| `type`      | enum                | `feature` · `bug` · `enhancement` · `chore` · `research` · `fix` · `docs` · `refactor` · `test` |
| `status`    | enum                | `open` · `in-progress` · `blocked` · `completed` · `cancelled`                                  |
| `scope`     | string \| `null`    | Primary capability, validated against consuming-project scope policy                            |
| `estimate`  | Fibonacci \| `null` | Human-set story points: `1`, `2`, `3`, `5`, `8`, `13`, `21`, or `null` while unestimated        |
| `milestone` | string \| `null`    | Milestone directory name (for example, `001-initial-release`), or `null`                        |
| `created`   | ISO date            | Set automatically on creation                                                                   |
| `updated`   | ISO date            | Updated automatically by `task:update`                                                          |

## `task:update` flags

```text
pnpm task:update -- <number> [options]

Options:
  --scope=<value>      Capability name, or "null" to clear
  --status=<value>     open | in-progress | blocked | completed | cancelled
  --type=<value>       feature | bug | enhancement | chore | research | fix | docs | refactor | test
  --title=<value>      New task title
  --milestone=<value>  Milestone ID, or "null" to clear
  --estimate=<value>   Human only: 1 | 2 | 3 | 5 | 8 | 13 | 21, or "null" to clear
```

Always validate after updating frontmatter, using the portable `validate-task.ts` command above or the toolkit-root shortcut.

## Estimates and subtasks

Estimates are human-owned planning metadata. New tasks always start at `null`; agents must not assign or change estimates. A human-set estimate of `8` or greater requires human-approved subtasks before full planning or execution. A null estimate leaves decomposition to the actual scope.

Generated task documents explain how to add optional `subtasks/` files, but do not include placeholder subtask links.

## Scope

Top-level tasks have a nullable `scope`; legacy tasks without the field are
unscoped. Use `--scope=<name>` when creating or updating and `--scope=null` to
clear. `task:list --scope=<name>` (or `--scope=null`) combines with `--status`;
matching parents retain the existing status-filtered subtask tree behavior.
Unknown scopes are rejected.

Scope policy belongs to the consuming project in `task-scopes.json`, resolved
from the process working directory. It contains `packagesDir` (relative to that
project), plus `planned` and `retired` name arrays. Valid scopes are the names
of directories in `packagesDir`, `repo`, and those configured names. If the file
is absent only null is allowed; the toolkit's own configuration is never used
as a fallback. This repository generates `scripts/tooling/task-scopes.generated.ts`
with `pnpm task:scopes:generate`; CI checks it for drift.

### Typed toolkit tooling

Toolkit TypeScript code can import `createTask`, `ProjectTaskInput`,
`ProjectTaskFrontmatter`, and `ProjectTaskTreeNode` from
`scripts/tooling/task.ts`. Their scopes use the generated `TaskScope` union;
`null` remains valid. For example:

```typescript
import { createTask } from './scripts/tooling/task.js'

await createTask({ title: 'Improve task tooling', scope: 'task' })
```

The entrypoint still validates against the current working directory's policy at
runtime. Generated types describe this repository, not arbitrary runtime data;
regenerate them when the policy changes. The reusable package types default to
`string` for dynamic consumers and can be specialized with their own scope union.

## GitHub worktree wrap

For the bundled workflow with GitHub, `origin` and a `main` base, check the
current branch and working tree, then preflight without publishing:

```bash
git status -sb
git fetch origin main
git merge-tree --write-tree origin/main HEAD
git diff origin/main...HEAD
```

Stop on unrelated changes, a dirty tree, merge conflicts or failed required
checks. Inspect the full diff and prepare a description. Check for an existing
PR before creating one:

```bash
branch=$(git branch --show-current)
gh pr list --head "$branch" --base main --json number,url
```

Push only when authorized (`git push -u origin "$branch"`). For an authorized
new PR with no existing match, use
`gh pr create --base main --head "$branch" --title "<title>" --body-file <description-file>`.
Otherwise report the existing URL and update its description only as requested.
