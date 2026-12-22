# Orchestrate

This capability is included when loading the toolkit Pi package. Its `skills/` directory provides the `orchestrate` skill. Load the toolkit once; standalone installation of this directory is optional and should not be combined with the toolkit.

Squire does not discover agents from Pi package manifests. Copy or link `agents/worker.md` into `~/.pi/agent/agents/` or a trusted project’s `.pi/agents/`. Replace existing symlinks to the former root `agents/worker.md` with the new path; check for existing definitions first.

Orchestration requires the separately advertised `select-model` skill and Squire. Tracked work items also require `session-tracker`; task-driven work requires `task` and `plan-task`, and human review requires `request-user-review`. Direct execution uses `execute-task` instead. Install or enable the relevant companion packages and reload Pi when their skills are missing; standalone installation does not bundle them.

See [questions to explore](docs/QUESTIONS.md) for future learning from use.
