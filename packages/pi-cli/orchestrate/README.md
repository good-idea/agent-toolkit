# Orchestrate

This capability is included when loading the toolkit Pi package. Its `skills/` directory provides the `orchestrate` skill. Load the toolkit once; standalone installation of this directory is optional and should not be combined with the toolkit.

Squire does not discover agents from Pi package manifests. Copy or link `agents/worker.md` into `~/.pi/agent/agents/` or a trusted project’s `.pi/agents/`. Replace existing symlinks to the former root `agents/worker.md` with the new path; check for existing definitions first.

Choose this route only for coordinated delegation. It uses Squire, the worker
and the separately advertised `select-model` skill. Use `session-tracker` for
tracked work and `request-user-review` for Lumiere. These aren't prerequisites
for following project instructions directly or working through subtasks in
sequence. If required delegation isn't available, report what's missing.

See [questions to explore](docs/QUESTIONS.md) for future learning from use.
