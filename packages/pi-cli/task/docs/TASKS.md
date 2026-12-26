# Task authoring

This guide describes how to write the body of a task document. For commands,
frontmatter fields, validation, and lifecycle rules, see the [task scripts guide](./cli.md).

## Write for the work

Use the generated task document as a starting point, not a rigid form:

- Write clearly for both humans and agents.
- Focus on clarity over structure.
- Add detail where it makes implementation or review easier; omit it when it does not.
- Keep requirements measurable so they can serve as acceptance criteria.

## Sections

The template provides `Summary`, `Context`, `Requirements`, `Approach`,
`Subtasks`, and `Postmortem`. Keep the sections that help communicate the work
and remove those that do not.

Add sections when they provide useful context, such as:

- **Dependencies** — work that must finish first
- **Technical details** — architecture or design decisions
- **Resources** — designs, documentation, or references
- **Discussion** — open questions and trade-offs
- **Testing strategy** — specific verification requirements
- **Rollout plan** — deployment or migration steps

For example, a small bug may not need an approach, a simple feature may not
need subtasks, and a research task may not have fully defined requirements.

## Subtasks

Create `subtasks/` only when the work needs independently trackable pieces.
List every created subtask in the parent task and link to its `SUBTASK.md`:

```text
docs/tasks/001-feature-name/
├── TASK.md
└── subtasks/
    ├── 001-subtask-name/
    │   └── SUBTASK.md
    └── 002-subtask-name/
        └── SUBTASK.md
```

## Postmortem

Keep useful lessons in the `## Postmortem` body, not in frontmatter. Include
models or cost only when reported by the harness (for example, via `/session`).
Omit unavailable metadata; don't estimate it or require a particular harness.
