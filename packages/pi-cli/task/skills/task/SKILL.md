---
name: task
description: >
  Create, update, plan, implement or close a task using the active project's
  workflow. Use for task files and task lifecycle requests, not every small PR.
---

# Task workflow

## Discover the project workflow first

Read the active worktree's applicable `AGENTS.md` and `docs/TASKS.md` when
present, then follow their references for the requested operation. Before
choosing tools, check local scripts, templates and nearby tasks for conventions
the guides leave open. A project can have task tooling without a task guide.

- Prefer the project's commands, working directory, template, metadata, status
  transitions, validation and formatting. Don't require toolkit dependencies,
  a personal formatter or extra fields for a project-owned operation.
- With partial guidance, fill only compatible gaps. For example, use a local
  template even without a generator. Don't run a bundled writer against an
  unfamiliar schema. If a project command fails, inspect any partial changes
  and resolve or report the failure; don't switch writers to bypass it.
- Without a project workflow, use the [bundled defaults](#bundled-defaults).
  If conventions conflict or compatibility is unclear, clarify the affected
  step before writing.

Follow checkout links for project instructions, including local skills.
For personal companions, use Pi-advertised absolute paths, not same-named
checkout copies. Resolve bundled links relative to this skill.

## Create or update

Check the working tree, branch and project rules **before any write**, including
a status change. Use the intended checkout and permitted branch; preserve
unrelated work. Starting a task doesn't authorize committing its status.

Search for related work before creating a task. Don't require a task for a
change the project allows without one. Create tasks sequentially when IDs
come from the checkout. Fill the template with known requirements and
observable acceptance criteria; don't expand the scope to fill optional fields.
Format and validate changes as the project directs. Inspect the resulting diff.

## Plan and implement

Read the task, linked milestone and listed subtasks. Flag missing references;
don't invent requirements. Respect human-owned estimates and the project's
decomposition rules before detailed planning. Get approval before creating
subtasks. Decomposition doesn't require delegation.

Follow checkout planning and implementation skills directly. Reuse agreed
scope, slices, verification and commit timing. Fill gaps with `plan-task` or
`execute-task`; use `orchestrate` for coordinated delegation when useful. Don't block ordinary work
on a missing companion. At implementation start, apply the project's status
transition once on the working branch, if required. Check off verified work
as directed. If a session tracker is active, keep direct follow-ups covered
as well as delegated work.

## Review and authorization

Carry forward permissions already granted for this scope. One request can
authorize several actions. Ask only for missing authority or a material change.

- **Planning:** agreement on direction isn't a request to commit.
- **Commit:** inspect the branch and staged diff. Commit only authorized
  changes; preserve unrelated work and don't create empty commits. A scoped
  commit doesn't close a task, push or publish a PR.
- **Whole-task review:** compare the diff with requirements. Run project checks
  for the changes, reusing results for unchanged inputs. Report failures,
  skipped checks and remaining work. Collect worker decisions and rationale.
  Apply project review and decision-record checkpoints at the specified stage;
  don't repeat unchanged prompts at commit time. A suggestion isn't permission
  to write a decision record.
- **Closure:** follow project completion criteria and obtain human approval
  for the whole task, not just a slice, plan or PR. Resolve failures or agree
  on a permitted disposition. Update and validate the task using the selected
  workflow. Commit that update only if authorized. Closure doesn't publish.
- **Publication:** a PR request doesn't close a task or authorize a merge.
  Include a branch push only when covered by the request and project rules.
- **Merge:** require explicit authorization and verify required checks on the
  current head. Never bypass protections or infer permission for cleanup.

## Wrap a worktree or prepare a PR

Work inside the assigned checkout. Determine the remote, base, branch and
publication procedure from the project and any existing PR. Review the actual
diff against that base, not just the log. Summarize the objective, changes,
checks, limitations and follow-ups. Reuse unchanged evidence. Stop before
publication if the intended changes aren't isolated, committed or verified
as required. Create or update the correct PR only when authorized; report
its URL. Wrapping alone doesn't authorize committing, pushing, merging or
removing a worktree.

## Bundled defaults

Use these conventions only where the project has not supplied its own:

- Follow the [CLI guide](../../docs/cli.md) for setup, commands, fields,
  estimates and validation. Read the [authoring guide](../../docs/TASKS.md)
  before drafting or changing task bodies. Use the bundled template and scripts
  from the consuming root; validate after every frontmatter change.
- Tasks live in `docs/tasks/NNN-name/TASK.md`. Resolve a non-null milestone
  under `docs/milestones/<directory>/MILESTONE.md`; note a missing file and
  continue if scope is clear. Mark the task `in-progress` at implementation
  start. Apply the CLI guide's estimate and subtask rules before detailed
  planning or execution.
- `completed` means ready for a PR, not merged. Require committed
  implementation, applicable checks with failures addressed or explicitly
  accepted, and whole-task approval. Record optional lessons in the body.
- For the default GitHub worktree wrap, confirm completion and a clean tree.
  Use the [manual preflight and PR commands](../../docs/cli.md#github-worktree-wrap)
  only if the project's remote and base match.
