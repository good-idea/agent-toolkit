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
