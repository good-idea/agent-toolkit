# Scripts

Repository-maintenance scripts are grouped by workflow:

- [Task scripts](../packages/pi-cli/task/docs/cli.md) — task creation, updates, validation, and listing (`pnpm task:*`).
- [Task authoring](../packages/pi-cli/task/docs/TASKS.md) — task bodies, subtasks, and postmortems.

Install dependencies with `pnpm install`. Standard checks are `pnpm type-check`,
`pnpm lint`, and `pnpm test`; see [setup](../README.md#setup) for the pinned
workflow and CI checks.

Some utilities do not have a pnpm alias. For example:

```bash
bash scripts/get_service_port.sh dev
```
