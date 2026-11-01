import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const source = resolve('.')
const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'toolkit-hooks-'))
  roots.push(root)
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    LEFTHOOK: '1',
    CI: 'false',
    MISE_TRUSTED_CONFIG_PATHS: root,
  }
  // No parent index/worktree variables may leak into fixture repositories.
  for (
    const key of ['GIT_INDEX_FILE', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'LEFTHOOK_BIN']
  ) delete env[key]
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' })
  git('init', '-q')
  git('config', 'user.name', 'Hook Tests')
  git('config', 'user.email', 'hook-tests@example.invalid')
  for (
    const file of [
      'scripts/tooling',
      'lefthook.yml',
      'biome.json',
      'dprint.json',
      'commitlint.config.mjs',
      'mise.toml',
      'rust-toolchain.toml',
    ]
  ) cpSync(join(source, file), join(root, file), { recursive: true })
  // Real, already installed binaries/config; no formatter/linter doubles.
  symlinkSync(join(source, 'node_modules'), join(root, 'node_modules'), 'dir')
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n')
  writeFileSync(join(root, 'package.json'), '{"private":true,"type":"module"}\n')
  writeFileSync(join(root, 'sample.ts'), 'export const count = 0\n')
  git('add', '.')
  // Fixture baseline only; never commit in the live repository.
  git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'chore: fixture baseline')
  const exec = (args: string[]) =>
    spawnSync(process.execPath, args, { cwd: root, env, encoding: 'utf8' })
  const install = exec(['scripts/tooling/install-hooks.mjs'])
  expect(install.status, install.stderr).toBe(0)
  // Invoke the ACTUAL installed shell hook, including Lefthook's command override.
  const hook = () =>
    spawnSync('sh', ['.git/hooks/pre-commit'], { cwd: root, env, encoding: 'utf8' })
  return {
    root,
    git,
    hook,
    exec,
    env,
    write: (file: string, text: string) => writeFileSync(join(root, file), text),
    read: (file: string) => readFileSync(join(root, file), 'utf8'),
  }
}

describe('repository hooks', () => {
  it(
    'rejects partial staging before any mutation and preserves both index and working tree',
    () => {
      const r = repo()
      r.write('sample.ts', 'export const count=1;\n')
      r.git('add', 'sample.ts')
      r.write('sample.ts', 'export const count=2; // unstaged\n')
      r.write('a-first.ts', 'export const first=1;\n')
      r.git('add', 'a-first.ts')
      const before = r.git('diff', '--binary', '--cached')
      const result = r.hook()
      expect(result.status).not.toBe(0)
      expect(result.stdout + result.stderr).toContain('Partially staged')
      expect(r.git('diff', '--binary', '--cached')).toBe(before)
      expect(r.read('sample.ts')).toBe('export const count=2; // unstaged\n')
      expect(r.read('a-first.ts')).toBe('export const first=1;\n')
    },
    30000,
  )

  it('formats and re-stages only complete staged files, including unusual literal names', () => {
    const r = repo()
    const file = '-space [x]\nname.ts'
    r.write(file, 'export const value=1;\n')
    r.git('--literal-pathspecs', 'add', '--', file)
    r.write('-space x\nname.ts', 'export const untouched=2;\n')
    r.write('sample.ts', 'export const count = 99 // unstaged\n')
    r.write('untracked.ts', 'export const hidden=1;\n')
    const result = r.hook()
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(r.git('show', `:${file}`)).toBe('export const value = 1\n')
    expect(r.read(file)).toBe('export const value = 1\n')
    expect(r.read('-space x\nname.ts')).toBe('export const untouched=2;\n')
    expect(r.git('show', ':sample.ts')).toBe('export const count = 0\n')
    expect(r.read('sample.ts')).toBe('export const count = 99 // unstaged\n')
    expect(r.git('ls-files', 'untracked.ts')).toBe('')
  }, 30000)

  it('rejects hidden unstaged content even when Git marks a staged file assume-unchanged', () => {
    const r = repo()
    r.write('sample.ts', 'export const count=1;\n')
    r.git('add', 'sample.ts')
    r.git('update-index', '--assume-unchanged', 'sample.ts')
    r.write('sample.ts', 'export const count=2; // hidden unstaged\n')
    const before = r.git('show', ':sample.ts')
    const result = r.hook()
    expect(result.status).not.toBe(0)
    expect(result.stdout + result.stderr).toContain('index flags')
    expect(r.git('show', ':sample.ts')).toBe(before)
    expect(r.read('sample.ts')).toBe('export const count=2; // hidden unstaged\n')
  }, 30000)

  it.each(['assume-unchanged', 'skip-worktree'])(
    'rejects initially identical staged files marked %s before formatting any file',
    (flag) => {
      const r = repo()
      r.write('sample.ts', 'export const count=1;\n')
      r.write('a-first.ts', 'export const first=1;\n')
      r.git('add', 'sample.ts', 'a-first.ts')
      r.git('update-index', `--${flag}`, 'sample.ts')
      const before = r.git('diff', '--binary', '--cached')
      const flagsBefore = r.git('ls-files', '-v', '-z')
      const result = r.hook()
      expect(result.status).not.toBe(0)
      expect(result.stdout + result.stderr).toContain('index flags')
      expect(result.stdout + result.stderr).toContain(`--no-${flag}`)
      expect(r.git('diff', '--binary', '--cached')).toBe(before)
      expect(r.git('ls-files', '-v', '-z')).toBe(flagsBefore)
      expect(r.git('show', ':sample.ts')).toBe('export const count=1;\n')
      expect(r.read('sample.ts')).toBe('export const count=1;\n')
      expect(r.read('a-first.ts')).toBe('export const first=1;\n')
    },
    30000,
  )

  it('re-stages safe lint fixes and shell formatting', () => {
    const r = repo()
    r.write('safe.ts', 'let local=1;console.log(local);\n')
    r.write('safe.sh', '#!/bin/sh\nif true; then\necho ok\nfi\n')
    r.git('add', 'safe.ts', 'safe.sh')
    const result = r.hook()
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(r.git('show', ':safe.ts')).toBe('const local = 1\nconsole.log(local)\n')
    expect(r.git('show', ':safe.sh')).toBe('#!/bin/sh\nif true; then\n  echo ok\nfi\n')
  }, 30000)

  it('rejects partial edits on a staged rename without losing either version', () => {
    const r = repo()
    r.git('mv', 'sample.ts', 'renamed.ts')
    r.write('renamed.ts', 'export const count = 3 // unstaged\n')
    const before = r.git('diff', '--binary', '--cached')
    const result = r.hook()
    expect(result.status).not.toBe(0)
    expect(result.stdout + result.stderr).toContain('Partially staged')
    expect(r.git('diff', '--binary', '--cached')).toBe(before)
    expect(r.read('renamed.ts')).toBe('export const count = 3 // unstaged\n')
  }, 30000)

  it('does not re-stage anything when a staged shell script fails ShellCheck', () => {
    const r = repo()
    r.write('bad.sh', '#!/bin/sh\necho $unsafe\n')
    r.git('add', 'bad.sh')
    const before = r.git('diff', '--binary', '--cached')
    expect(r.hook().status).not.toBe(0)
    expect(r.git('diff', '--binary', '--cached')).toBe(before)
  }, 30000)

  it('rejects staged synthetic secrets before formatting and redacts output', () => {
    const r = repo()
    // Public synthetic fixture, constructed so the test source is not a secret finding.
    const fake = `ghp_${'Abcdef0123456789'.repeat(3).slice(0, 36)}`
    r.write('token.txt', `token=${fake}\n`)
    r.git('add', 'token.txt')
    const before = r.git('diff', '--binary', '--cached')
    const result = r.hook()
    expect(result.status).not.toBe(0)
    expect(result.stdout + result.stderr).not.toContain(fake)
    expect(r.git('diff', '--binary', '--cached')).toBe(before)
  }, 30000)

  it('preserves staged deletion and rejects symlinks rather than formatting their targets', () => {
    const r = repo()
    r.git('rm', 'sample.ts')
    expect(r.hook().status).toBe(0)
    expect(r.git('diff', '--cached', '--name-status')).toBe('D\tsample.ts\n')
    symlinkSync('package.json', join(r.root, 'linked.json'))
    r.git('add', 'linked.json')
    const before = r.read('package.json')
    expect(r.hook().status).not.toBe(0)
    expect(r.read('package.json')).toBe(before)
  }, 30000)

  it('refuses an inherited hooksPath without changing global or local Git config', () => {
    const r = repo()
    const config = join(r.root, 'global.gitconfig')
    const contents = '[core]\n  hooksPath = /inherited/hooks\n'
    writeFileSync(config, contents)
    r.env.GIT_CONFIG_GLOBAL = config
    const result = r.exec(['scripts/tooling/install-hooks.mjs'])
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('core.hooksPath is already configured')
    expect(readFileSync(config, 'utf8')).toBe(contents)
    expect(
      spawnSync('git', ['config', '--local', '--get', 'core.hooksPath'], {
        cwd: r.root,
        env: r.env,
        encoding: 'utf8',
      }).status,
    ).toBe(1)
  })

  it('does not override configured hooksPath and enforces Conventional Commits', () => {
    const r = repo()
    r.git('config', 'core.hooksPath', '/custom/hooks')
    expect(r.exec(['scripts/tooling/install-hooks.mjs']).status).not.toBe(0)
    expect(r.git('config', '--get', 'core.hooksPath')).toBe('/custom/hooks\n')
    for (
      const [message, status] of [
        ['agent: add tooling (#017)', 0],
        ['feat(tooling): add runner', 0],
        ['bad: nope', 1],
        ['chore: ', 1],
        [`chore: ${'x'.repeat(73)}`, 1],
      ]
    ) {
      r.write('message', `${message}\n`)
      const result = spawnSync('sh', ['.git/hooks/commit-msg', 'message'], {
        cwd: r.root,
        env: r.env,
        encoding: 'utf8',
      })
      expect(result.status, result.stdout + result.stderr).toBe(status)
    }
  }, 30000)
})
