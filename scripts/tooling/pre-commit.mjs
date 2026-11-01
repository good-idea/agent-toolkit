import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { git, isShell, maintained, run, splitPaths } from './files.mjs'

// Reject rather than stash: never let automatic git add capture unstaged edits.
// Check ALL staged paths before running any mutating command, including renames
// and deletions (a recreated deleted path must not be accidentally re-added).
const staged = splitPaths(git(['diff', '--cached', '--name-only', '--no-renames', '-z']))
const unstaged = new Set(splitPaths(git(['diff', '--name-only', '--no-renames', '-z'])))
const partial = staged.filter((file) => unstaged.has(file))
if (partial.length) {
  throw new Error(
    `Partially staged paths are not supported. No files were changed. Stage the complete file or stash its unstaged changes yourself, then retry:\n${
      partial.map((p) => JSON.stringify(p)).join('\n')
    }`,
  )
}
if (git(['ls-files', '-u', '-z'])) throw new Error('Resolve unmerged paths before committing')
const files = splitPaths(
  git(['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACM', '-z']),
)
  .filter(maintained)
// Ordinary git add may ignore these entries even when their initial bytes match.
// With -v, lowercase tags mean assume-unchanged; S/s means skip-worktree.
const eligible = new Set(files)
const flagged = splitPaths(git(['ls-files', '-v', '-z']))
  .filter((entry) => eligible.has(entry.slice(2)) && (/^[a-z]/.test(entry) || entry[0] === 'S'))
if (flagged.length) {
  throw new Error(
    `Staged paths with assume-unchanged or skip-worktree index flags cannot be auto-fixed. No files were changed. Clear the flags explicitly with git update-index --no-assume-unchanged -- <path> and git update-index --no-skip-worktree -- <path>, then review and re-stage the intended content before retrying:\n${
      flagged.map((entry) => JSON.stringify(entry.slice(2))).join('\n')
    }`,
  )
}
for (const file of files) {
  if (!lstatSync(file).isFile()) {
    throw new Error(`Refusing to auto-fix non-regular file: ${JSON.stringify(file)}`)
  }
  // Be conservative with checkout filters too: only fix byte-identical content.
  const indexed = execFileSync('git', ['show', `:${file}`], { maxBuffer: 32 * 1024 * 1024 })
  if (!readFileSync(file).equals(indexed)) {
    throw new Error(
      `Partially staged or checkout-filtered path: ${
        JSON.stringify(file)
      }. Working tree must match the index byte-for-byte before auto-fixing. No files were changed.`,
    )
  }
}
// Scan the index first. Output is always redacted, including in CI.
run('gitleaks', ['git', '--pre-commit', '--staged', '--redact', '--no-banner'])
for (const file of files) {
  // Individual argv entries and explicit ./ prevent shell/glob/option injection.
  const arg = `./${file}`
  if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|json|jsonc)$/.test(file)) {
    run('pnpm', [
      'exec',
      'biome',
      'lint',
      '--write',
      '--error-on-warnings',
      '--no-errors-on-unmatched',
      arg,
    ])
  }
  if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|json|jsonc|md|markdown|toml)$/.test(file)) {
    // stdin avoids interpreting valid Git filenames as formatter globs.
    const formatted = execFileSync('dprint', ['fmt', '--stdin', resolve(file)], {
      input: readFileSync(file),
      maxBuffer: 32 * 1024 * 1024,
    })
    writeFileSync(file, formatted)
  }
  if (isShell(file)) {
    run('shfmt', ['-w', '-i', '2', '-ci', '--', file])
    run('shellcheck', ['--', file])
  }
}
// Never git add -A: preserve unrelated unstaged/untracked paths and deletions.
// No re-staging on failure; review any working-tree fixes and retry.
if (files.length) run('git', ['--literal-pathspecs', 'add', '--', ...files])
