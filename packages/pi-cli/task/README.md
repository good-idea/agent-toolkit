# Task workflow

Task creation, planning, execution, and document validation. The toolkit loads
its `task`, `plan-task`, and `execute-task` skills automatically. The scripts
and templates operate on project data in the current working directory; see the
[CLI guide](docs/cli.md) and [authoring guide](docs/TASKS.md). The package
may also be installed independently as a Pi package; avoid loading it twice.

For standalone use, install this package’s runtime dependencies. Its skills require `plan-task`/`execute-task` within this package as applicable; orchestration requires the separately advertised `orchestrate` skill, and delegated work requires `select-model`. If a needed skill is missing, install or enable its package and reload Pi; do not assume a sibling checkout.

See [questions to explore](docs/QUESTIONS.md) for future learning from use.
