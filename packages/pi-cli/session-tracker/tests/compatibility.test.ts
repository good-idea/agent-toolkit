import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { statusReport } from '../src/report.js'
import { createSessionStore } from '../src/store.js'

const roots: string[] = []

afterEach(async function cleanup() {
  await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

async function legacyStore(snapshot: unknown) {
  const root = await mkdtemp(join(tmpdir(), 'tracker-legacy-'))
  roots.push(root)
  const store = createSessionStore(root, 'session')
  await store.init({ version: 1, focus: null, returnTo: [], threads: [], patches: [] }, {
    type: 'init',
  })
  const path = join(root, 'session', 'snapshot.json')
  const history = join(root, 'session', 'events.jsonl')
  await writeFile(path, `${JSON.stringify({ revision: 1, snapshot })}\n`)
  return { store, path, history }
}

it('reads legacy state without writing and persists canonical statuses on the next update', async () => {
  const snapshot = {
    version: 1,
    focus: 'T',
    returnTo: [],
    threads: [{ id: 'T', title: 'Thread', status: 'planning' }],
    patches: [
      { id: '01', thread: 'T', title: 'Unstarted', status: 'planned' },
      { id: '02', thread: 'T', title: 'Working', status: 'implementing', dependsOn: ['01'] },
      { id: '03', thread: 'T', title: 'Review', status: 'needs-review' },
      { id: '04', thread: 'T', title: 'Feedback', status: 'needs-feedback' },
      { id: '05', thread: 'T', title: 'Complete', status: 'agent-reviewed', reviewMode: 'agent' },
      { id: '06', thread: 'T', title: 'Approved', status: 'approved' },
    ],
    batch: { approved: ['02', '03'] },
  }
  const { store, path, history } = await legacyStore(snapshot)
  await writeFile(
    history,
    `${
      JSON.stringify({
        revision: 1,
        timestamp: '2026-01-01T00:00:00.000Z',
        type: 'batch-authorize',
        affectedId: '02',
      })
    }\n`,
  )
  const before = await readFile(path, 'utf8')
  const events = await readFile(history, 'utf8')
  const state = await store.read()
  expect(state.snapshot.threads[0].status).toBe('parked')
  expect(state.snapshot.patches.map(patch => patch.status)).toEqual([
    'parked',
    'active',
    'ready',
    'waiting',
    'done',
    'done',
  ])
  expect(state.snapshot.patches[3]).toMatchObject({ needsHuman: true })
  expect(state.snapshot.patches[1].dependsOn).toEqual(['01'])
  expect(state.snapshot).not.toHaveProperty('batch')
  expect(await readFile(path, 'utf8')).toBe(before)
  expect(await readFile(history, 'utf8')).toBe(events)
  await store.update(current => ({ snapshot: current, event: { type: 'update' } }))
  expect(JSON.parse(await readFile(path, 'utf8')).snapshot).toEqual(state.snapshot)
  expect((await readFile(history, 'utf8')).startsWith(events)).toBe(true)
})

it('does not repair invalid legacy approval or rewrite the files', async () => {
  const snapshot = {
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 'T', title: 'Thread', status: 'planning' }],
    patches: [{
      id: 'P',
      thread: 'T',
      title: 'Invalid',
      status: 'approved',
      review: {
        state: 'blocked',
        worktree: '/work',
        branch: 'main',
        checks: 'none',
        next: 'fix',
        reason: 'blocked',
      },
    }],
  }
  const { store, path, history } = await legacyStore(snapshot)
  const before = await readFile(path, 'utf8')
  const events = await readFile(history, 'utf8')
  await expect(store.read()).rejects.toThrow(/invalid snapshot/i)
  expect(await readFile(path, 'utf8')).toBe(before)
  expect(await readFile(history, 'utf8')).toBe(events)
})

it('rejects legacy status in new writes', async () => {
  const { store } = await legacyStore({
    version: 1,
    focus: null,
    returnTo: [],
    threads: [],
    patches: [],
  })
  await expect(store.update(snapshot => ({
    snapshot: { ...snapshot, threads: [{ id: 'T', title: 'Thread', status: 'planning' as never }] },
    event: { type: 'update' },
  }))).rejects.toThrow(/invalid snapshot/i)
  expect((await store.read()).revision).toBe(1)
})

it('keeps legacy handoffs and unfinished review outcomes from releasing work', async () => {
  const details = {
    handoffId: '1a5c9422-a800-4b06-9e18-8c34e9973f6a',
    worktree: '/work',
    branch: 'branch',
    revision: 'a'.repeat(40),
    window: 'window',
    tuicrPath: '/review',
    checks: 'passed',
    next: 'review',
  }
  const open = { state: 'open', ...details }
  const snapshot = {
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 'T', title: 'Thread', status: 'planning' }],
    patches: [
      { id: 'A', thread: 'T', title: 'Open', status: 'agent-reviewed', review: open },
      {
        id: 'B',
        thread: 'T',
        title: 'Blocked',
        status: 'agent-reviewed',
        review: {
          state: 'blocked',
          worktree: '/work',
          branch: 'branch',
          checks: 'none',
          next: 'fix',
          reason: 'blocked',
          humanAction: 'respond',
        },
      },
      {
        id: 'C',
        thread: 'T',
        title: 'Changes',
        status: 'agent-reviewed',
        review: {
          ...details,
          state: 'completed',
          outcome: 'changes-requested',
        },
      },
      {
        id: 'D',
        thread: 'T',
        title: 'Superseded',
        status: 'agent-reviewed',
        review: {
          state: 'superseded',
          previous: open,
          next: 'fresh review',
        },
      },
      { id: 'E', thread: 'T', title: 'Parked', status: 'parked', review: open },
      { id: 'F', thread: 'T', title: 'Human', status: 'human-review' },
    ],
  }
  const { store } = await legacyStore(snapshot)
  const patches = (await store.read()).snapshot.patches
  expect(patches.map(patch => patch.status)).toEqual([
    'waiting',
    'blocked',
    'ready',
    'parked',
    'parked',
    'waiting',
  ])
  expect(patches[0].review).toEqual(open)
  expect(patches[1].review).toMatchObject({ state: 'blocked', humanAction: 'respond' })
  expect(patches[3].review).toMatchObject({ state: 'superseded', previous: open })
  expect(patches[5]).toMatchObject({ needsHuman: true })
})

it('rejects invalid legacy references after status conversion without writing', async () => {
  const snapshot = {
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 'T', title: 'Thread', status: 'planning' }],
    patches: [{ id: 'P', thread: 'T', title: 'Patch', status: 'planned', dependsOn: ['missing'] }],
  }
  const { store, path, history } = await legacyStore(snapshot)
  const before = await readFile(path, 'utf8')
  const events = await readFile(history, 'utf8')
  await expect(store.read()).rejects.toThrow(/invalid snapshot/i)
  expect(await readFile(path, 'utf8')).toBe(before)
  expect(await readFile(history, 'utf8')).toBe(events)
})

it('does not mistake a completed human review for a new request for attention', async () => {
  const details = {
    state: 'completed',
    handoffId: '1a5c9422-a800-4b06-9e18-8c34e9973f6a',
    worktree: '/work',
    branch: 'branch',
    revision: 'a'.repeat(40),
    window: 'window',
    tuicrPath: '/review',
    checks: 'passed',
    next: 'continue',
  }
  const snapshot = {
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 'T', title: 'Thread', status: 'active' }],
    patches: [
      {
        id: 'commented',
        thread: 'T',
        title: 'Commented',
        status: 'human-review',
        review: { ...details, outcome: 'commented' },
      },
      {
        id: 'changes',
        thread: 'T',
        title: 'Changes',
        status: 'human-review',
        review: { ...details, outcome: 'changes-requested' },
      },
      {
        id: 'feedback',
        thread: 'T',
        title: 'Feedback',
        status: 'needs-feedback',
        review: { ...details, outcome: 'commented' },
      },
    ],
    batch: { approved: ['changes'] },
  }
  const { store, path, history } = await legacyStore(snapshot)
  const before = await readFile(path, 'utf8')
  const events = await readFile(history, 'utf8')
  const state = (await store.read()).snapshot
  expect(state.patches[0]).toMatchObject({ status: 'waiting', review: { outcome: 'commented' } })
  expect(state.patches[0].needsHuman).toBeUndefined()
  expect(state.patches[1]).toMatchObject({
    status: 'ready',
    review: { outcome: 'changes-requested' },
  })
  expect(state.patches[2]).toMatchObject({ status: 'waiting', needsHuman: true })
  expect(statusReport(state, 'attention').patches.map(patch => patch.id)).toEqual(['feedback'])
  expect(statusReport(state, 'actionable').patches.map(patch => patch.id)).toEqual(['changes'])
  expect(await readFile(path, 'utf8')).toBe(before)
  expect(await readFile(history, 'utf8')).toBe(events)
})

it('reads six-status snapshots with batch metadata without changing statuses or files', async () => {
  const snapshot = {
    version: 1,
    focus: 'T',
    returnTo: [],
    threads: [{ id: 'T', title: 'Thread', status: 'active' }],
    patches: [
      { id: 'P', thread: 'T', title: 'Ready', status: 'ready' },
      { id: 'Q', thread: 'T', title: 'Parked', status: 'parked' },
    ],
    batch: { approved: ['Q'] },
  }
  const { store, path, history } = await legacyStore(snapshot)
  const before = await readFile(path, 'utf8')
  const events = await readFile(history, 'utf8')
  const state = await store.read()
  expect(state.snapshot.patches.map(patch => patch.status)).toEqual(['ready', 'parked'])
  expect(state.snapshot).not.toHaveProperty('batch')
  expect(await readFile(path, 'utf8')).toBe(before)
  expect(await readFile(history, 'utf8')).toBe(events)
  await store.update(current => ({ snapshot: current, event: { type: 'update' } }))
  expect(JSON.parse(await readFile(path, 'utf8')).snapshot).toEqual(state.snapshot)
  expect((await readFile(history, 'utf8')).startsWith(events)).toBe(true)
})

it.each([
  ['six-status', 'active', 'ready'],
  ['historical', 'planning', 'planned'],
])(
  'rejects invalid %s batch references without changing files',
  async (_generation, threadStatus, patchStatus) => {
    for (const approved of [['missing'], ['P', 'P'], ['bad id']]) {
      const snapshot = {
        version: 1,
        focus: null,
        returnTo: [],
        threads: [{ id: 'T', title: 'Thread', status: threadStatus }],
        patches: [{ id: 'P', thread: 'T', title: 'Patch', status: patchStatus }],
        batch: { approved },
      }
      const { store, path, history } = await legacyStore(snapshot)
      const before = await readFile(path, 'utf8')
      const events = await readFile(history, 'utf8')
      await expect(store.read()).rejects.toThrow(/invalid snapshot/i)
      expect(await readFile(path, 'utf8')).toBe(before)
      expect(await readFile(history, 'utf8')).toBe(events)
    }
  },
)

it('rejects batch metadata on updates without changing stored files', async () => {
  const { store, path, history } = await legacyStore({
    version: 1,
    focus: null,
    returnTo: [],
    threads: [],
    patches: [],
  })
  const before = await readFile(path, 'utf8')
  const events = await readFile(history, 'utf8')
  await expect(store.update(snapshot => ({
    snapshot: { ...snapshot, batch: { approved: [] } },
    event: { type: 'update' },
  }))).rejects.toThrow(/batch/i)
  expect(await readFile(path, 'utf8')).toBe(before)
  expect(await readFile(history, 'utf8')).toBe(events)
})
