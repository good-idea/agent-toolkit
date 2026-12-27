import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { discover } from '../extensions/workspace-sources.js'

test('scopes running sessions to the actual Git repository and retains linked removed workers', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-sources-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const cwd = join(root, 'repo'), foreign = join(cwd, 'foreign'), other = join(root, 'other')
  mkdirSync(cwd)
  const git = (...args: string[]) => execFileSync('git', ['-C', cwd, ...args])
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
  git('worktree', 'add', '-qb', 'feature', other)
  mkdirSync(foreign)
  execFileSync('git', ['-C', foreign, 'init', '-q'])
  const save = (dir: string, file: string, data: unknown) => {
    mkdirSync(join(root, dir), { recursive: true, mode: 0o700 })
    writeFileSync(join(root, dir, file), `${JSON.stringify(data)}\n`, { mode: 0o600 })
  }
  save('mail/running', 'peer.json', {
    address: 'peer',
    cwd: other,
    pid: process.pid,
    state: 'busy',
  })
  save('mail/running', 'foreign.json', {
    address: 'foreign',
    cwd: foreign,
    pid: process.pid,
    state: 'idle',
  })
  save('mail/running', 'dead.json', { address: 'dead', cwd, pid: 99999999, state: 'busy' })
  save('squire/trees', 'lead.json', {
    version: 2,
    root: 'lead',
    entries: [{
      id: 'job',
      sessionId: 'worker',
      cwd: other,
      identity: { parent: 'lead', root: 'lead' },
      launch: { name: 'worker-name' },
      finished: true,
    }],
  })
  const source = { agentDir: root, mailRoot: join(root, 'mail'), cwd, sessionId: 'lead' }
  const first = await discover(source)
  expect(first.branches).toEqual(['feature', 'main'])
  expect(first.sessions).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'peer', activity: 'busy' }),
      expect.objectContaining({
        id: 'worker',
        delegationId: 'job',
        name: 'worker-name',
        parent: 'lead',
      }),
    ]),
  )
  expect(first.sessions.map(s => s.id)).not.toContain('foreign')
  expect(first.sessions.map(s => s.id)).not.toContain('dead')
  git('worktree', 'remove', other)
  expect((await discover(source)).sessions).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: 'worker', finished: true })]),
  )
})

test('reads only the header for offline sessions with tracker snapshots, not conversation ancestry', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-headers-')), cwd = join(root, 'repo')
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(cwd)
  execFileSync('git', ['-C', cwd, 'init', '-q'])
  mkdirSync(join(root, 'session-tracker', 'peer'), { recursive: true, mode: 0o700 })
  writeFileSync(join(root, 'session-tracker', 'peer', 'snapshot.json'), '{}', { mode: 0o600 })
  mkdirSync(join(root, 'sessions', 'project'), { recursive: true, mode: 0o700 })
  writeFileSync(
    join(root, 'sessions', 'project', 'timestamp_peer.jsonl'),
    `${
      JSON.stringify({ type: 'session', id: 'peer', cwd, parentSession: 'unrelated' })
    }\nnot json\n`,
    { mode: 0o600 },
  )
  const result = await discover({
    agentDir: root,
    mailRoot: join(root, 'mail'),
    cwd,
    sessionId: 'self',
  })
  expect(result.sessions).toContainEqual({ id: 'peer', cwd: realpathSync(cwd) })
  expect(result.sessions.map(s => s.id)).not.toContain('unrelated')
})

test('preserves live cwd and selects the latest delegation while including recorded repositories', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-precedence-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const cwd = join(root, 'repo'), live = join(cwd, 'live'), stale = join(cwd, 'stale')
  mkdirSync(live, { recursive: true })
  mkdirSync(stale)
  execFileSync('git', ['-C', cwd, 'init', '-q'])
  const save = (dir: string, file: string, value: unknown) => {
    mkdirSync(join(root, dir), { recursive: true, mode: 0o700 })
    writeFileSync(join(root, dir, file), JSON.stringify(value), { mode: 0o600 })
  }
  save('mail/running', 'peer.json', { address: 'peer', cwd: live, pid: process.pid, state: 'idle' })
  save('session-tracker/peer', 'snapshot.json', {})
  save('sessions/project', 'timestamp_peer.jsonl', { type: 'session', id: 'peer', cwd: stale })
  const identity = { commonDir: join(cwd, '.git') }
  save('squire/trees', 'tree.json', {
    version: 2,
    root: 'untracked',
    entries: [
      {
        id: 'old',
        sessionId: 'peer',
        cwd: stale,
        workspace: { git: { identity } },
        finished: true,
      },
      {
        id: 'new',
        sessionId: 'peer',
        cwd: stale,
        workspace: { git: { identity } },
        finished: true,
      },
      { id: 'other', sessionId: 'offline', cwd: stale, workspace: { git: { identity } } },
      {
        id: 'foreign',
        sessionId: 'foreign',
        cwd: live,
        workspace: { git: { identity: { commonDir: join(root, 'elsewhere') } } },
      },
    ],
  })
  const result = await discover({
    agentDir: root,
    mailRoot: join(root, 'mail'),
    cwd,
    sessionId: 'self',
  })
  expect(result.sessions).toContainEqual(
    expect.objectContaining({
      id: 'peer',
      cwd: realpathSync(live),
      delegationId: 'new',
      finished: false,
    }),
  )
  expect(result.sessions).toContainEqual(
    expect.objectContaining({ id: 'offline', delegationId: 'other' }),
  )
  expect(result.sessions.map(s => s.id)).not.toContain('foreign')
})
