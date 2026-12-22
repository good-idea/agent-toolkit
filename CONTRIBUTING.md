# Contributing Guidelines

## Code Style

### General Principles

- Write clear, self-documenting code
- Prefer readability over cleverness
- Keep functions small and focused
- Use descriptive variable and function names

### JavaScript/TypeScript

- Prefer `const` over `let` when possible
- Use async/await over promise chains
- Destructure objects and arrays when appropriate

### Git Commits

Use Conventional Commits format:

```
<type>: <short description> (#NNN)
```

Types: `feat`, `fix`, `refactor`, `style`, `test`, `docs`, `chore`, `agent`

- Write in the imperative mood ("Add feature" not "Added feature")
- Keep the subject line ≤ 72 characters
- Reference the task number when applicable

### Pull Requests

- Create a descriptive PR title
- Include a summary of changes in the PR body
- Reference the related task
- Ensure all checks pass before requesting review

## Testing

- Write tests for new functionality
- Run tests and checks relevant to the changes; use `pnpm test` when the full test suite is appropriate

## Code Review

- Be constructive and respectful
- Focus on code quality and maintainability
- Approve when satisfied with changes

## Reproducible tooling

Use the pinned tools through mise (see [setup](README.md#setup)). Use `just` as
our language-neutral workflow runner; do not add mise tasks. pnpm scripts remain
leaf entrypoints for the JS tooling and task scripts, never wrappers back to
Just. New projects belong under `packages/`; Pi CLI capabilities belong in `packages/pi-cli/<name>/`.

### Resource and project layout

Each capability belongs in `packages/pi-cli/<name>/`; group resources that are used
and developed together, rather than making one package per skill. A package may
expose multiple skills while retaining their public skill names. Keep
independently useful workflows separate, and keep shared repository data and
tooling (including `docs/tasks/`, `docs/milestones/`, and repository-wide
guidance) at the root.

Every Pi package must contain a `README.md` describing its capability, exposed
resources, and use, plus a `package.json` with its package metadata and Pi
manifest. Add only the directories the package needs: `skills/`, `extensions/`,
`prompts/`, `agents/`, `docs/`, `src/`, `scripts/`, `templates/`, and `tests/`
are conventions, not a required scaffold. Keep skill-local references, scripts,
assets, and licenses alongside the skill that uses them. Move detailed
documentation, templates, source, and tests with the capability they support.

A package may include `docs/QUESTIONS.md` with future-facing questions about
usage; it is optional, not a required file. When exploring them, sample eligible
non-use and counterexamples as well as uses, and distinguish missing evidence
from failure. Keep raw or private transcripts out of the repository.

Declare each package's imported runtime dependencies in its `dependencies`;
Pi-provided host packages belong in `peerDependencies` with `"*"`, not runtime
`dependencies` or bundles. Declare development dependencies where needed for
repository checks. The `packages/pi-cli/*` pnpm workspace already includes new nested
packages: run `pnpm install` after adding a workspace package or changing
dependencies, and commit the resulting
`pnpm-lock.yaml` changes. Local Pi packages are not installed by Pi, so their
runtime dependency tree must already be available.

`vitest.config.ts` uses explicit projects and include patterns: add or extend a
project for new tests or `pnpm test` will not discover them. Include new
TypeScript sources and tests in `tsconfig.json` or an appropriate dedicated
config, and ensure the root `type-check` script invokes any new config. Verify
with the relevant tests and type check, including test discovery rather than
assuming a successful empty run means coverage.

### Pi package registration

The repository is the installed Pi package; nested manifests are not composed
by Pi automatically. Declare public resources in each package's `pi` manifest,
then run `pnpm pi:generate` and commit the root manifest in the same change.
`pnpm pi:check` (also in `just ci`) checks generation without writing. Root resource registrations are generated, not hand-maintained. Root-level
`skills/`, `prompts/`, `extensions/`, and `themes/` are rejected to prevent
unregistered resources; place them in a package instead.

Use explicit `./` paths relative to the nested package, without globs or
exclusions. Extensions must name individual JS/TS entry files, not directories
or helper modules. Skills, prompts, and themes may name files or directories.
Targets must exist within the package. Duplicate and overlapping registrations,
and duplicate public skill or prompt names, are errors. Ordinary libraries,
agents (including the Squire worker), and tooling are not Pi resources.
The generator inspects resource metadata but never loads extension code.

Document toolkit loading as the default, with standalone installation optional.
Install the toolkit from a stable checkout kept on main; a local Pi package follows
that directory’s files, not a branch name. Test worktree resources separately
rather than repointing the whole installation; see [agent tool configuration](docs/SKILLS.md#agent-tool-configuration).
Do not add separate entries to personal Pi settings unless explicitly requested;
loading both the toolkit and a nested package can duplicate resources. Use
`/reload` to verify resource discovery in Pi after changes.

### Formatting and lint ownership

- **dprint** owns JS/TS (including JSX/TSX and module extensions), JSON/JSONC,
  Markdown, and TOML repository-wide, including dot-directories and docs.
  Plugin versions are pinned in `dprint.json`. Formatting migration can change
  historical document layout, but must not rewrite their historical content.
- **Biome** only lints JS/TS/JSON: its formatter and assists are disabled. The
  recommended rule preset is enabled. Non-null assertions are allowed to match
  existing TypeScript invariant/test idioms; narrowly documented suppressions
  cover legacy SDK payload boundaries, not whole files or directories.
- **shfmt** owns POSIX/Bash shell formatting (2 spaces, indented case arms);
  **ShellCheck** checks shell correctness, including executable shell shebangs
  without a `.sh` extension. CI discovers tracked and nonignored new files.
- **EditorConfig** defines shared whitespace for other text (YAML/Just included).
  dprint does not support YAML or Just syntax; do not pass them to Biome's
  formatter. There are no Rust sources yet; rustfmt will own them when added.
- Dependencies, worktrees, build/coverage/target outputs, `generated/` directories
  and `*.generated.*` are excluded. JSON lockfiles are not formatted; pnpm owns
  `pnpm-lock.yaml`. Keep new output paths explicitly excluded in tooling configs.

Run `just format` to format and `pnpm lint:fix` for **safe** Biome fixes. Review
fixes; no unsafe fix mode is used by hooks. `just ci` runs non-mutating format,
full lint, type checks, tests (including hook safety), and redacted Gitleaks Git
history scanning. CI uses full history and a frozen pnpm install. Secret
scanning uses upstream defaults, not broad allowlists or historical baselines.

### Git hooks

Install explicitly with `just hooks` (or `pnpm hooks:install`). This refuses any
configured `core.hooksPath`, including inherited settings; resolve conflicts
yourself rather than silently resetting global configuration. There is no
pre-push hook. Reinstall after changing hook configuration.

The Lefthook pre-commit pipeline scans the **index** for secrets with Gitleaks,
then applies safe Biome fixes, dprint/shfmt formatting, and ShellCheck to staged
files. Only the original eligible staged paths are re-staged after all checks
succeed. Names are passed as arguments, not interpolated shell fragments.
Symlinks are rejected rather than allowing tools to mutate their targets.

**Partially staged paths are rejected before any mutation.** Stage the complete
file, or manually stash its unstaged changes before retrying. Other unstaged and
untracked files are left alone. Staged eligible paths marked `assume-unchanged`
or `skip-worktree` are rejected before any mutation, even when their working
bytes initially match the index: ordinary `git add` may not re-stage fixes for
these entries. Clear flags explicitly with
`git update-index --no-assume-unchanged -- <path>` and
`git update-index --no-skip-worktree -- <path>`, then review and re-stage only the
intended content before retrying. The hook never clears flags automatically.
The auto-fix guard also compares file bytes to the index; checkout filters or
CRLF conversion that changes bytes are conservatively rejected too. On tool
failure the index is not re-staged;
working-tree fixes may remain for review. Don't edit files concurrently with a
running commit hook.

Lefthook 2.2.2 normally hides partial changes before commands run, even without
`stage_fixed`. Our supported `lefthook` command override passes
`--no-stage-fixed --no-auto-install`, disabling that behavior so our guard can
reject safely. Use installed hooks rather than bare `lefthook run pre-commit`;
the latter does not use the executable override. The integration tests execute
the actual installed hooks in isolated temporary repositories.

The commit-msg hook uses commitlint: the documented types (including `agent`),
optional scopes, nonempty subject, and 72-character header limit. Imperative
wording and task references remain review conventions, not fragile heuristics.
CI validates PR commit ranges too.

Hooks are convenience checks, not a security boundary. `git commit --no-verify`
or `LEFTHOOK=0` bypasses them intentionally; report any bypass in review and run
`just ci`. CI is authoritative and still checks the full repository/history.
