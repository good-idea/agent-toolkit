import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { executeTracker } from '../src/app.js'

test('shared operations persist mutations and return unformatted snapshots and reports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tracker-app-'))
  const session = { root: join(dir, 'tracker'), sessionId: 'session' }
  try {
    const initial = await executeTracker({ type: 'init', reason: 'start' }, session)
    expect(initial).toMatchObject({ focus: null, threads: [], workItems: [] })
    await executeTracker({
      type: 'thread-create',
      data: { parent: null, id: '01', title: 'Work', status: 'active' },
      reason: 'create',
    }, session)
    expect(await executeTracker({ type: 'show' }, session)).toMatchObject({
      threads: [{ id: '01', title: 'Work', status: 'active' }],
    })
    const history = await readFile(join(session.root, session.sessionId, 'events.jsonl'), 'utf8')
    expect(history).toContain('"reason":"create"')
    const report = await executeTracker({ type: 'status', view: 'full' }, session)
    expect(report).toMatchObject({ threads: [{ id: '01', title: 'Work' }] })
    expect(await readFile(join(session.root, session.sessionId, 'events.jsonl'), 'utf8')).toBe(
      history,
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('public operations reject unsafe explicit identities before accessing files', async () => {
  const { createSessionStore } = await import('../src/index.js')
  const root = await mkdtemp(join(tmpdir(), 'tracker-identity-'))
  try {
    await expect(executeTracker({ type: 'init' }, { root: 'relative', sessionId: 'safe' }))
      .rejects.toThrow('absolute')
    await expect(executeTracker({ type: 'show' }, { root, sessionId: '../escape' }))
      .rejects.toThrow('Invalid session ID')
    await expect(createSessionStore(root, 'safe').read()).rejects.toThrow('does not exist')
    const checkout = join(root, 'checkout')
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(checkout, '.git'), { recursive: true })
    await expect(
      executeTracker({ type: 'init' }, { root: join(checkout, 'tracker'), sessionId: 'safe' }),
    )
      .rejects.toThrow('Git checkout')
    await expect(createSessionStore(join(checkout, 'tracker'), 'safe').read())
      .rejects.toThrow('Git checkout')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
