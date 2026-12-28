import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import {
  briefWorkspace,
  joinGroup,
  recordIntent,
  workspace,
  workspaceOverview,
} from '../extensions/workspace.js'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'projection-')))
  roots.push(root)
  const cwd = join(root, 'repo'), child = join(cwd, 'nested')
  const agentDir = join(root, 'agent')
  mkdirSync(cwd)
  mkdirSync(agentDir, { mode: 0o700 })
  const git = (...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { stdio: 'pipe' })
  git('init', '-q', '-b', 'main')
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.org',
    'commit',
    '--allow-empty',
    '-qm',
    'base',
  )
  git('worktree', 'add', '-qb', 'feature', child)
  const source = { agentDir, mailRoot: join(root, 'mail'), cwd, sessionId: 'lead' }
  const dispatch = (path: string) => {
    const dir = join(agentDir, 'squire', 'trees')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeFileSync(
      join(dir, 'lead.json'),
      JSON.stringify({
        version: 2,
        root: 'lead',
        entries: [{
          id: 'launch',
          sessionId: 'worker',
          cwd: path,
          identity: { parent: 'lead', root: 'lead' },
          finished: true,
        }],
      }),
      { mode: 0o600 },
    )
  }
  dispatch(child)
  return { source, child, git, dispatch, agentDir, root }
}

test('rejects intent for main, parent checkout and the current target branch', async () => {
  const { source, child, dispatch } = fixture()
  dispatch(source.cwd)
  await expect(recordIntent(source, 'launch', 'feature')).rejects.toThrow()
  dispatch(child)
  await expect(recordIntent(source, 'launch', 'feature')).rejects.toThrow()
  await recordIntent(source, 'launch', 'main')
  dispatch(child)
  await expect(recordIntent({ ...source, cwd: child }, 'launch', 'main')).rejects.toThrow()
})

test('inherits an absent parent group, and leave clears the group', async () => {
  const { source, child } = fixture()
  await joinGroup(source, 'team', 'owner')
  const worker = { ...source, cwd: child, sessionId: 'worker' }
  expect((await workspace(worker, { self: true })).agents[0]?.group).toBe('team')
  await joinGroup(source, '')
  expect((await workspace(worker, { self: true })).agents[0]?.group).toBeUndefined()
})

test('reports changed intent and does not attach a removed nested checkout to its parent', async () => {
  const { source, child, git } = fixture()
  await joinGroup(source, 'team')
  await recordIntent(source, 'launch', 'main')
  git('-C', child, 'checkout', '-qb', 'changed')
  expect((await workspace(source)).attention.join(' ')).toContain('intended checkout changed')
  git('worktree', 'remove', child)
  mkdirSync(child)
  const report = await workspace(source, { group: 'team' })
  expect(report.worktrees.map(tree => tree.path)).toEqual([source.cwd])
  expect(report.agents.find(a => a.id === 'worker')?.branch).toBeUndefined()
  const full = await workspace(source)
  expect(full.agents.find(a => a.id === 'worker')?.branch).toBeUndefined()
  expect(full.attention.join(' ')).toContain('intended worktree missing')
})

test('unsafe metadata does not prevent the rest of the projection', async () => {
  const { source, agentDir, root } = fixture()
  symlinkSync(root, join(agentDir, 'workspace'))
  const result = await workspace(source)
  expect(result.agents.map(a => a.id)).toContain('lead')
  expect(result.worktrees.length).toBe(2)
  expect(result.attention.join(' ')).toContain('Workspace metadata unavailable')
})

test('overview hides quiet finished workers but retains self and explicit history', async () => {
  const { source, child } = fixture()
  expect((await workspace(source)).agents.map(a => a.id)).toContain('worker')
  const quiet = await workspaceOverview(source)
  expect(quiet.agents.map(a => a.id)).not.toContain('worker')
  expect(quiet.hiddenFinished).toBe(1)
  expect((await workspaceOverview(source, { all: true })).agents.map(a => a.id)).toContain('worker')
  expect(
    (await workspaceOverview({ ...source, cwd: child, sessionId: 'worker' }, { self: true })).agents
      .map(a => a.id),
  ).toEqual(['worker'])
  await recordIntent(source, 'launch', 'main')
  expect((await workspaceOverview(source)).agents.map(a => a.id)).toContain('worker')
})

test('brief workspace keeps attention and routing without repeating the git inventory', async () => {
  const { source, git, child } = fixture()
  await recordIntent(source, 'launch', 'main')
  git('branch', 'side')
  git('-C', child, 'checkout', '-qb', 'changed')
  const full = await workspaceOverview(source)
  const brief = briefWorkspace(full)
  expect(brief).toMatchObject({
    inventory: { worktrees: 2, branches: 2 },
    attention: full.attention,
  })
  expect(brief.agents).toContainEqual(
    expect.objectContaining({ id: 'worker', parent: 'lead', target: 'main' }),
  )
  expect(brief).not.toHaveProperty('worktrees')
  expect(brief).not.toHaveProperty('branches')
  expect(brief.attention.join(' ')).toContain('intended checkout changed')
})
