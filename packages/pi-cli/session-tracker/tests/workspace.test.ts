import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { joinGroup, recordIntent, workspace } from '../extensions/workspace.js'
import { createTestTracker } from './cli-harness.js'

function fixture() {
  const { root, run } = createTestTracker('lead')
  const cwd = join(root, 'repo')
  const child = join(root, 'other checkout')
  const git = (...args: string[]) => execFileSync('git', ['-C', cwd, ...args])
  mkdirSync(cwd)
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
  const source = { agentDir: root, mailRoot: join(root, 'mail'), cwd, sessionId: 'lead' }
  const worker = '4211fcd6-372b-48c8-a04d-f2d647bc0237'
  function save(dir: string, name: string, data: unknown) {
    mkdirSync(join(root, dir), { recursive: true, mode: 0o700 })
    writeFileSync(join(root, dir, name), JSON.stringify(data) + '\n', { mode: 0o600 })
  }
  const dispatch = () =>
    save('squire/trees', 'lead.json', {
      version: 2,
      root: 'lead',
      entries: [{
        id: 'launch',
        sessionId: worker,
        cwd: child,
        identity: { parent: 'lead', root: 'lead' },
        finished: true,
        launch: { name: 'contract' },
      }],
    })
  return { root, run, source, worker, child, save, dispatch, git }
}

test('joins by identity rather than shared cwd and refreshes against Git without initializing trackers', async () => {
  const { root, source, worker, child, save, dispatch, git } = fixture()
  dispatch()
  for (const [address, cwd] of [['peer', source.cwd], ['outside', root]] as const) {
    save('mail/running', address + '.json', { address, cwd, pid: process.pid, state: 'busy' })
  }
  const first = await workspace(source)
  expect(first.agents).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'peer', role: 'independent', activity: 'busy' }),
    expect.objectContaining({ id: 'lead', role: 'primary' }),
    expect.objectContaining({ id: worker, parent: 'lead', role: 'worker', branch: 'feature' }),
  ]))
  expect(JSON.stringify(first)).not.toContain('outside')
  expect(existsSync(join(root, 'session-tracker'))).toBe(false)
  await joinGroup(source, '017', 'Inbox')
  await recordIntent(source, 'launch', 'main')
  const self = await workspace({ ...source, sessionId: worker, cwd: child }, { self: true })
  expect(self.agents).toMatchObject([{ id: worker, parent: 'lead', group: '017', target: 'main' }])
  git('worktree', 'remove', child)
  const next = await workspace(source, { group: '017' })
  expect(next.agents.map(a => a.id)).toEqual(['lead', worker])
  expect(next.agents[1]?.branch).toBeUndefined()
  expect(next.attention.join(' ')).toContain('missing')
  expect((await workspace(source)).branches).toContain('feature')
})

test('discovers an offline tracked peer by header, not conversation ancestry, and links the exact assignment', async () => {
  const { source, worker, save, dispatch, run } = fixture()
  dispatch()
  for (
    const args of [['init'], ['thread-create', { id: '01', title: 'Delivery', parent: null }], [
      'work-item-create',
      {
        thread: '01',
        id: '02',
        title: 'Contract',
        status: 'active',
        worker: { sessionId: worker, delegationId: 'launch' },
      },
    ]] as const
  ) {
    expect((await run(...args)).stderr).toBe('')
  }
  save('sessions/project', 'time_lead.jsonl', {
    type: 'session',
    cwd: source.cwd,
    id: 'lead',
    parentSession: 'unrelated',
  })
  const report = await workspace({ ...source, sessionId: 'peer' })
  expect(report.agents.find(a => a.id === worker)?.items).toMatchObject([{
    id: '02',
    title: 'Contract',
  }])
  expect(report.agents.find(a => a.id === 'lead')?.parent).toBeUndefined()
  await expect(recordIntent({ ...source, sessionId: 'peer' }, 'launch', 'main')).rejects.toThrow()
})
