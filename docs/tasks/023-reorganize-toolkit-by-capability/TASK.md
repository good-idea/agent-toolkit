---
id: "023"
title: "Reorganize toolkit by capability"
slug: "reorganize-toolkit-by-capability"
type: "refactor"
status: "in-progress"
estimate: null
milestone: null
created: "2026-12-20"
updated: "2026-12-20"
scope: "repo"
---

# Reorganize toolkit by capability

## Summary

Give each toolkit capability one home under `packages/<name>/`. Use the same
conventions for a skill, a workflow with several skills, and a Pi extension
with a CLI. Make task scope identify the capability, not the individual skill.

## Boundaries

Group resources that are used and developed together. A package can expose
several skills without changing their public names. Keep independently useful
workflows separate: orchestrate can run without a formal task, and both review
skills belong to review. Preserve the single toolkit installation.

Keep project data (`docs/tasks/` and `docs/milestones/`), shared development
tooling, and repository-wide guidance at the root. Move templates and usage
guides with their tools. Do not create a milestone or per-scope documents.

## Requirements and rollout

Implement in reviewable slices. Keep the toolkit usable between slices.

1. Document package conventions in CONTRIBUTING.md. Require a README and
   package.json for Pi packages. Use only relevant directories: skills,
   extensions, prompts, agents, docs, src, scripts, templates, tests. Keep
   skill-local references, scripts, assets and licenses with the skill.
2. Generate root Pi resource registrations from package manifests. Resolve
   public entry points relative to each package, preserve unrelated root
   settings and support unmigrated resources during the transition. Add a
   non-mutating CI check for drift, missing paths and duplicate registrations.
3. Make `packages/task/` the reference package. Bring together task, plan-task,
   execute-task, task scripts, schemas, tests, task and milestone templates,
   and authoring and CLI docs. Preserve root pnpm task commands and ensure
   they operate on the consuming project's documents.
4. Move the other skills, prompts and agent definitions. Group request-agent-review
   and request-user-review under review; keep the worker with orchestrate.
   Verify how agents are discovered before relocating them. Give standalone
   capabilities such as interview-me and clarify their own packages.
5. Move root extensions into packages and normalize existing packages including
   session-tracker, select-model and pi-wakatime. Keep Pi entry points explicit,
   move shared logic into src, and co-locate tests and detailed documentation.
   Update imports, skill links, test discovery, TypeScript configs and guidance.
6. Add nullable top-level TASK scope with a validated TypeScript union derived
   from package directory names plus repo and explicitly configured planned
   and retired names. Keep that policy in the consuming project. Support
   creation, update, clearing, validation and list filtering by scope and
   status. Missing scope defaults to null. Backfill existing TASKs by primary
   capability without changing estimates, statuses or historical body content.
7. Make the root README a package catalog. Remove superseded resource
   directories and stale references after checking discovery and links.

## Scope examples

- task covers task creation, planning and execution; review covers both
  review skills. Use repo for shared infrastructure like this migration.
- 001 and 003: writing-good-tests; 002: orchestrate; 008: session-tags.
- 013 and 020: session-notepad (planned); 019 and 021: session-tracker.
- Leave exploratory work without a clear owner, such as 010, unscoped.

The earlier scope prototype is stashed as `32e835f`. Inspect it for reusable
CLI and validation changes, not as the final list of scopes.

## Verification

- Compare resource inventory before and after. Check Pi /reload for missing
  or duplicate resources and exercise a skill-only and a mixed package.
- Verify generation is idempotent and CI catches stale registrations. Check
  moved skill references and ensure migrated test suites still run.
- Exercise task commands in a fixture project, including unknown scope
  rejection, clearing, combined filtering and legacy documents.
- Validate affected tasks and run pnpm task:validate-all and
  mise exec -- just ci before review.

## References

- [Pi monorepo with package-local implementation and tests](https://github.com/narumiruna/pi-extensions/tree/main/packages)
- [Extensions with supporting skills](https://github.com/nicknisi/pi-extensions/tree/main/packages)
- [Single-skill and multi-skill plugins](https://github.com/anthropics/claude-plugins-official/tree/main/plugins)
