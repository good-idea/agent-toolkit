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
Just. New projects of every language belong in `packages/<name>/`.

### Resource and project layout

Choose the owner before creating files:

- A standalone shared skill goes in `skills/<name>/SKILL.md`; a skill owned by
  a package goes in `packages/<name>/skills/<skill>/SKILL.md`. Reserve
  `.agents/skills/` for repository-only instructions. Use matching lowercase
  hyphenated skill and directory names and frontmatter with `name` and a
  description of both the work and when to use it. See
  [skill authoring](docs/SKILLS.md#adding-a-skill).
- Shared prompt templates go in `prompts/`, or in the owning package's
  `prompts/` when bundled with it. Add new independent extensions and their
  tools under a new `packages/<name>/`; put a tool that extends an existing
  extension in that extension's package or existing `extensions/` owner. An
  extension registers tools; a tool is not a separate Pi resource entry.
- Shared Squire agent definitions live in `agents/` and must be exposed to
  Squire separately, as described in [background workers](README.md#background-workers). They are not Pi
  package manifest resources. Personal themes belong in `~/.dotfiles/pi/themes`;
  personal settings, credentials, and runtime data stay outside this repository.
- Ordinary non-Pi projects also go in `packages/<name>/`, but need no Pi
  manifest or resource registration. Do not create empty resource directories
  or boilerplate for resources a project does not expose.

For example, the existing `session-tracker` package has this abbreviated shape:

```text
packages/session-tracker/
  package.json
  extensions/index.ts
  skills/session-tracker/SKILL.md
  tests/*.test.ts
```

Its nested `package.json` declares its identity, peers and resources (excerpt):

```json
{
  "name": "@good-idea/session-tracker",
  "private": true,
  "keywords": ["pi-package"],
  "type": "module",
  "peerDependencies": {
    "@earendil-works/pi-coding-agent": "*",
    "@earendil-works/pi-tui": "*",
    "typebox": "*"
  },
  "pi": { "extensions": ["./extensions/index.ts"], "skills": ["./skills"] }
}
```

The root `package.json` separately exposes those resources (excerpt; retain the
other entries):

```json
{
  "pi": {
    "extensions": ["./packages/session-tracker/extensions/index.ts"],
    "skills": ["./packages/session-tracker/skills"]
  }
}
```

Declare each package's imported runtime dependencies in its `dependencies`;
Pi-provided host packages belong in `peerDependencies` with `"*"`, not runtime
`dependencies` or bundles. Declare development dependencies where needed for
repository checks. The `packages/*` pnpm workspace already includes new nested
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

The repository itself is an installed Pi package. When adding a Pi package under
`packages/<name>/`, register its resources in the root `package.json` → `pi`
manifest automatically, alongside existing package entries:

- Add `./packages/<name>/skills` to `pi.skills` when it exposes skills.
- Add its extension entry point to `pi.extensions` when it exposes extensions;
  use the package's public entry point, not a broad glob over helper modules.
- Likewise register exposed prompts or themes in `pi.prompts` or `pi.themes`.
- Keep the nested package's own `pi` manifest for independent installation.
  Root paths are relative to the repository root; nested manifests are not
  automatically composed into the root manifest.
- Do not register ordinary libraries or tooling that expose no Pi resources.

Document toolkit loading as the default, with standalone installation optional.
Install the toolkit from a stable checkout kept on main; a local Pi package follows
that directory’s files, not a branch name. Test worktree resources separately
rather than repointing the whole installation; see [agent tool configuration](docs/SKILLS.md#agent-tool-configuration).
Do not add separate entries to personal Pi settings unless explicitly requested;
loading both the toolkit and a nested package can duplicate resources. Check that
registered paths exist and match the nested manifest, and use `/reload` to verify
resource discovery in Pi after changes.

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
