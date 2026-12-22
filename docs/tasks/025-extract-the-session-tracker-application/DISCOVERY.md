# Task 025 discovery and verification plan

Baseline: local `main` at `93b505d` (the milestone documentation commit, after the Pi package relocation). This task needs no other milestone implementation.

## Inventory

- The native entry point is `packages/pi-cli/session-tracker/extensions/index.ts`, registered at the toolkit root along with the tracker skill. It registers six deferred tools plus `/tracker`; the adapter uses the session manager's current ID, not a caller-supplied ID. The command owns the modal, footer, interactive clear confirmation, and worker/review navigation. The footer is display-only, not permission or prompt injection.
- The TS CLI entry point uses Commander via `src/program.ts`. It and the adapter both use `executeTracker` and deterministic reports. `/tracker` reuses the argument parser/program; the independent executable should preserve the explicit command boundary and preview-only CLI clear. Companion consumers include the tracker and orchestration skills/docs, the human review skill and `docs/SKILLS.md`. Root pnpm workspace, lockfile, TypeScript, Vitest and manifest tooling need to know about the new separation.
- Users select identity via `PI_SESSION_ID` and `PI_CODING_AGENT_DIR` (default `~/.pi/agent`). Storage is private local snapshot JSON and revision-matched JSONL history, outside Git, serialized by a per-session lock. An absent session is not an empty or partial existing tracker. Snapshots use version 1 today, including historical vocabularies handled by `legacy.ts`. Do not move the directory or silently create a second tracker for the same identity.
- Working-tree Lumiere is coordinated by the review skill and does not manufacture pinned approval. Pinned review includes the worktree, exact revision, viewer identity and generated round ID; those values matter independently of the work status. Tuicr is still accepted in schemas, operation/help branches, tests and tracker instructions. Retain historical TASK records as written; remove active support.
- Task 024 proposes explicit cloning into a new Pi conversation with provenance and re-verification. It is unmerged, not a dependency; preserve the existing local identity and consistent read contract but do not add cloning or migrate state.

## Agreed approach and trade-offs

1. Rename the tracker concept to WorkItem across the implementation and active consumers. Keep IDs and behavior; leave Git patches and capital-T TASKs alone. Clean break: write version 2; reject prior snapshots without rewriting them or retaining the legacy normalizer or command aliases. A copy and the prior toolkit revision are the inspection path. Keeping non-Tuicr v1 data readable would require retaining old storage semantics alongside the renamed public contract; Joseph chose the clean break instead.
2. Remove active Tuicr support while preserving the matching Lumiere round, revision and verified viewer rules. Never reinterpret prior evidence as Lumiere.
3. Move the existing application, reports, validation, private store and program into `packages/session-tracker/`. Export a deliberate library entry point and standalone bin; keep UI and Pi identity integration in the adapter. No configuration framework or host SDK in the application. Extracting the existing seam avoids a parallel implementation and a client-by-client migration.

Verify and locally commit slices in order. No push or merge. Leave human review and task closure pending.

## Checks and evidence

- Baseline verified: 197 automated tracker tests across 15 files. Real Pi 1.10.0 loaded the worktree extension via `-e` with isolated agent storage and no model. After `/tracker init`, the existing CLI seeded thread `01` and ready patch `02`; on reopening the same ID, `/tracker` rendered the two titles and footer count, and the CLI actionable report showed the same records. No personal files were used as fixtures. This baseline did not run model calls or open a live review.
- For each code slice, run tracker tests, root type checks and relevant lint/format checks. Add regression coverage for unsupported state remaining untouched (including initialization and incomplete session handling), and preserve round identity, wrong revision/viewer, late feedback and working-tree review checks.
- On the integrated tree, verify generated Pi registration, build/pack/install in an unrelated directory without Pi or toolkit dependencies, and exercise programmatic use and the executable against the same storage. Run real Pi CLI with disposable state, verify native operations, overlay, footer, navigation behavior and restart/shared CLI reads. Verify pinned and working-tree Lumiere where available; distinguish real-host checks from automated fixtures.
- Run CI-equivalent checks. Record exact reproducible steps, expected result, cleanup and remaining Joseph-only checks in `USER-TESTS.md`.
