import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'

const script = path.resolve('scripts/tooling/pi-manifest.mjs')
const roots: string[] = []
function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'pi-manifest-'))
  roots.push(root)
  put(
    root,
    'package.json',
    JSON.stringify({ name: 'root', pi: { custom: 'kept', extensions: ['./stale.ts'] } }, null, 2)
      + '\n',
  )
  return root
}
function put(root: string, file: string, content: string) {
  const full = path.join(root, file)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, content)
}
function run(root: string, ...args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' })
}
function pkg(root: string, name: string, pi: object) {
  put(root, `packages/pi-cli/${name}/package.json`, JSON.stringify({ pi }))
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

test('generation composes package paths, removes stale entries and is idempotent; check is nonmutating', () => {
  const root = fixture()
  put(root, 'packages/pi-cli/z/extensions/index.ts', 'throw new Error("must not execute")')
  put(
    root,
    'packages/pi-cli/a/skills/new/SKILL.md',
    '---\nname: new\ndescription: new\n---\nBody\n',
  )
  pkg(root, 'z', { extensions: ['./extensions/index.ts'] })
  pkg(root, 'a', { skills: ['./skills'] })
  const before = readFileSync(path.join(root, 'package.json'), 'utf8')
  expect(run(root, '--check').status).toBe(1)
  expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(before)
  expect(run(root).status).toBe(0)
  const generated = readFileSync(path.join(root, 'package.json'), 'utf8')
  expect(JSON.parse(generated).pi).toEqual({
    custom: 'kept',
    extensions: ['./packages/pi-cli/z/extensions/index.ts'],
    skills: ['./packages/pi-cli/a/skills'],
  })
  expect(run(root, '--check').status).toBe(0)
  expect(run(root).status).toBe(0)
  expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(generated)
})

test('check catches drift after package manifest changes without writing', () => {
  const root = fixture()
  expect(run(root).status).toBe(0)
  put(root, 'packages/pi-cli/new/skills/new/SKILL.md', '---\nname: new\ndescription: new\n---\n')
  pkg(root, 'new', { skills: ['./skills'] })
  const stale = readFileSync(path.join(root, 'package.json'), 'utf8')
  expect(run(root, '--check').status).toBe(1)
  expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(stale)
  expect(run(root).status).toBe(0)
  expect(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).pi.skills).toEqual([
    './packages/pi-cli/new/skills',
  ])
  expect(run(root, '--check').status).toBe(0)
})

test.each(['skills', 'prompts', 'extensions', 'themes'])(
  'rejects unregistered root %s resources without modifying the manifest',
  (type) => {
    const root = fixture()
    put(root, `${type}/hidden.md`, 'resource')
    const before = readFileSync(path.join(root, 'package.json'), 'utf8')
    expect(run(root).status).toBe(1)
    expect(run(root, '--check').stderr).toContain('Unregistered root resource')
    expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(before)
  },
)

test.each([
  ['missing', { extensions: ['./missing.ts'] }, 'Missing'],
  ['directory extension', { extensions: ['./ext'] }, 'explicit'],
  ['overlap', { skills: ['./skills', './skills/one'] }, 'Overlapping'],
  ['glob', { skills: ['./skills/*'] }, 'explicit'],
])('rejects %s without modifying the root manifest', (_name, pi, message) => {
  const root = fixture()
  put(root, 'packages/pi-cli/a/ext/file.ts', '')
  put(root, 'packages/pi-cli/a/skills/one/SKILL.md', '---\nname: one\ndescription: one\n---\n')
  pkg(root, 'a', pi)
  const before = readFileSync(path.join(root, 'package.json'), 'utf8')
  const result = run(root)
  expect(result.status).toBe(1)
  expect(result.stderr.toLowerCase()).toContain(message.toLowerCase())
  expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(before)
})

test.each(['skills', 'prompts'])('rejects duplicate public %s names across packages', (type) => {
  const root = fixture()
  for (const name of ['a', 'b']) {
    if (type === 'skills') {
      put(
        root,
        `packages/pi-cli/${name}/skills/same/SKILL.md`,
        '---\nname: same\ndescription: same\n---\n',
      )
    } else put(root, `packages/pi-cli/${name}/prompts/same.md`, 'prompt')
    pkg(root, name, { [type]: [`./${type}`] })
  }
  const result = run(root)
  expect(result.status).toBe(1)
  expect(result.stderr.toLowerCase()).toContain('collision')
})

test('missing skill description fails generation and check without modifying the manifest', () => {
  const root = fixture()
  put(root, 'packages/pi-cli/a/skills/broken/SKILL.md', '---\nname: broken\n---\nBody\n')
  pkg(root, 'a', { skills: ['./skills'] })
  const before = readFileSync(path.join(root, 'package.json'), 'utf8')
  for (const args of [[], ['--check']]) {
    const result = run(root, ...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('broken/SKILL.md')
    expect(result.stderr).toContain('description is required')
    expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(before)
  }
})

test.each([
  ['invalid name', 'name: Bad_Name\ndescription: valid', 'name contains invalid characters'],
  ['overlong description', `name: valid\ndescription: ${'x'.repeat(1025)}`, 'description exceeds'],
])('rejects %s even when Pi loads the skill', (_label, frontmatter, diagnostic) => {
  const root = fixture()
  put(root, 'packages/pi-cli/a/skills/valid/SKILL.md', `---\n${frontmatter}\n---\nBody\n`)
  pkg(root, 'a', { skills: ['./skills'] })
  const before = readFileSync(path.join(root, 'package.json'), 'utf8')
  for (const args of [[], ['--check']]) {
    const result = run(root, ...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('valid/SKILL.md')
    expect(result.stderr).toContain(diagnostic)
    expect(readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(before)
  }
})

test('real repository manifest passes the check', () => {
  expect(() => execFileSync(process.execPath, [script, '--check'], { cwd: path.resolve('.') })).not
    .toThrow()
})
