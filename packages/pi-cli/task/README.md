# Task workflow

Task creation, planning, execution, and document validation. The toolkit loads
its `task`, `plan-task`, and `execute-task` skills automatically. The scripts
and templates operate on project data in the current working directory; see the
[CLI guide](docs/cli.md) and [authoring guide](docs/TASKS.md). The package
may also be installed independently as a Pi package; avoid loading it twice.

Follow the active project's instructions and task tooling first. Only the
bundled CLI needs this package's runtime dependencies. Collaborators can use
the project's workflow without installing personal skills. Use `plan-task`
for open planning decisions and `execute-task` for direct work. Coordinated
delegation uses the separately advertised `orchestrate` and `select-model`
skills; a standalone task install doesn't bundle them.

See [questions to explore](docs/QUESTIONS.md) for future learning from use.
