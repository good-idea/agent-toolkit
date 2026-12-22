import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const scripts = fileURLToPath(new URL('../scripts/', import.meta.url))
const root = fileURLToPath(new URL('../../../../', import.meta.url))
const tsx = fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url))

it('runs task commands in a project without local templates, without changing repository data', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'task-project-'))
  try {
    mkdirSync(path.join(fixture, 'docs/tasks'), { recursive: true })
    copyFileSync(path.join(root, 'dprint.json'), path.join(fixture, 'dprint.json'))
    const before = dataDigest()
    const run = (script: string, ...args: string[]) =>
      execFileSync(tsx, [path.join(scripts, `${script}.ts`), ...args], {
        cwd: fixture,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${path.join(root, 'node_modules/.bin')}:${process.env.PATH}`,
        },
      })
    run('create-task', 'Fixture task', '--type=bug')
    const task = path.join(fixture, 'docs/tasks/001-fixture-task/TASK.md')
    expect(readFileSync(task, 'utf8')).toContain('# Fixture task')
    expect(run('validate-task', '001')).toContain('OK')
    run('update-task', '001', '--status=in-progress')
    expect(run('list-tasks', '--status=in-progress')).toContain('Fixture task')
    expect(run('validate-all')).toContain('OK')
    run('fix-order')
    expect(dataDigest()).toBe(before)
  } finally {
    rmSync(fixture, { recursive: true, force: true })
  }
})

function dataDigest(): string {
  const hash = createHash('sha256')
  function visit(directory: string) {
    for (
      const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name)
      )
    ) {
      const file = path.join(directory, entry.name)
      hash.update(file)
      if (entry.isDirectory()) visit(file)
      else if (entry.isFile()) hash.update(readFileSync(file))
    }
  }
  visit(path.join(root, 'docs/tasks'))
  visit(path.join(root, 'docs/milestones'))
  return hash.digest('hex')
}

it('uses only the consuming project scope policy for creation, update, validation, and tree filtering', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'task-scopes-'))
  try {
    mkdirSync(path.join(fixture, 'docs/tasks'), { recursive: true })
    copyFileSync(path.join(root, 'dprint.json'), path.join(fixture, 'dprint.json'))
    const run = (script: string, ...args: string[]) =>
      execFileSync(tsx, [path.join(scripts, `${script}.ts`), ...args], {
        cwd: fixture,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: `${path.join(root, 'node_modules/.bin')}:${process.env.PATH}`,
        },
      })
    // The toolkit has a goal package; the unrelated fixture must not inherit it.
    expect(() => run('create-task', 'Bad', '--scope=goal')).toThrow()
    run('create-task', 'Legacy')
    const legacy = path.join(fixture, 'docs/tasks/001-legacy/TASK.md')
    writeFileSync(legacy, readFileSync(legacy, 'utf8').replace(/^scope: null\n/m, ''))
    expect(run('validate-task', '001')).toContain('OK')
    mkdirSync(path.join(fixture, 'packages/alpha'), { recursive: true })
    writeFileSync(
      path.join(fixture, 'task-scopes.json'),
      JSON.stringify({ packagesDir: 'packages', planned: ['future'], retired: ['old'] }),
    )
    run('create-task', 'First', '--scope=alpha', '--status=blocked')
    run('create-task', 'Second', '--scope=future')
    run('create-task', 'Third', '--scope=old')
    const subdir = path.join(fixture, 'docs/tasks/002-first/subtasks/001-child')
    mkdirSync(subdir, { recursive: true })
    writeFileSync(
      path.join(subdir, 'SUBTASK.md'),
      '---\nid: "001"\ntitle: "Child"\ntype: "feature"\nstatus: "open"\n---\n',
    )
    const filtered = run('list-tasks', '--scope=alpha', '--status=open')
    expect(filtered).toContain('First')
    expect(filtered).toContain('Child')
    expect(filtered).not.toContain('Second')
    expect(run('list-tasks', '--scope=null')).toContain('Legacy')
    expect(() => run('list-tasks', '--scope=goal')).toThrow()
    expect(() => run('update-task', '002', '--scope=goal')).toThrow()
    run('update-task', '002', '--scope=repo')
    expect(run('list-tasks', '--scope=repo')).toContain('First')
    run('update-task', '002', '--scope=null')
    expect(run('list-tasks', '--scope=null')).toContain('First')
    const second = path.join(fixture, 'docs/tasks/003-second/TASK.md')
    writeFileSync(
      second,
      readFileSync(second, 'utf8').replace('scope: "future"', 'scope: "unknown"'),
    )
    expect(() => run('validate-task', '003')).toThrow()
  } finally {
    rmSync(fixture, { recursive: true, force: true })
  }
})

it('detects generated scope drift after a package is added', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'task-scopes-generator-'))
  try {
    mkdirSync(path.join(fixture, 'packages/alpha'), { recursive: true })
    mkdirSync(path.join(fixture, 'scripts/tooling'), { recursive: true })
    writeFileSync(
      path.join(fixture, 'task-scopes.json'),
      JSON.stringify({ packagesDir: 'packages', planned: [], retired: [] }),
    )
    const generator = path.join(root, 'scripts/tooling/task-scopes.ts')
    const run = (...args: string[]) =>
      execFileSync(tsx, [generator, ...args], { cwd: fixture, stdio: 'pipe' })
    run()
    expect(readFileSync(path.join(fixture, 'scripts/tooling/task-scopes.generated.ts'), 'utf8'))
      .toContain('"alpha"')
    run('--check')
    mkdirSync(path.join(fixture, 'packages/beta'))
    expect(() => run('--check')).toThrow()
  } finally {
    rmSync(fixture, { recursive: true, force: true })
  }
})
