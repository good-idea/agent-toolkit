import { join } from 'node:path'
import { expect, test } from 'vitest'
import { parseSnapshot } from '../src/model.js'
import { createSessionStore } from '../src/store.js'
import { createTestTracker } from './cli-harness.js'

async function statusSession(patches: object[]) {
  const { root, json } = createTestTracker('workflow')
  const store = createSessionStore(join(root, 'session-tracker'), 'workflow')
  await store.init(
    parseSnapshot({
      version: 1,
      focus: null,
      returnTo: [],
      threads: [{ id: 't', title: 'Work', status: 'active' }],
      patches,
    }),
    { type: 'init' },
  )
  return { json }
}

test('blocked preparation without human action is absent from attention but explicit feedback remains visible', async () => {
  const blocked = {
    state: 'blocked',
    worktree: '/tmp/work',
    branch: 'feature',
    checks: 'pending',
    next: 'Retry',
    reason: 'Tool unavailable',
  }
  const { json } = await statusSession([
    { id: 'p', title: 'Patch', thread: 't', status: 'blocked', review: blocked },
    {
      id: 'f',
      title: 'Feedback',
      thread: 't',
      status: 'waiting',
      needsHuman: true,
      review: blocked,
    },
    {
      id: 'h',
      title: 'Human',
      thread: 't',
      status: 'blocked',
      review: { ...blocked, humanAction: 'Allow staging' },
    },
  ])
  expect(
    (await json('status', '--view', 'attention', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['f', 'h'])
  expect((await json('status', '--json')).patches).toMatchObject([
    { id: 'p', status: 'blocked', review: { state: 'blocked', reason: 'Tool unavailable' } },
    { id: 'f', status: 'waiting', needsHuman: true },
    { id: 'h', status: 'blocked', review: { humanAction: 'Allow staging' } },
  ])
})

test('saved changes-requested agent review is actionable without releasing its dependent', async () => {
  const review = {
    state: 'completed',
    outcome: 'changes-requested',
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/work',
    branch: 'feature',
    checks: 'passed',
    next: 'Fix findings',
    revision: 'a'.repeat(40),
    tuicrPath: '/tmp/review.json',
    window: 's:1 review',
  }
  const { json } = await statusSession([
    { id: 'p', title: 'Patch', thread: 't', status: 'ready', review },
    { id: 'd', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['p'] },
  ])
  expect((await json('status', '--view', 'attention', '--json')).patches).toEqual([])
  expect(
    (await json('status', '--view', 'actionable', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['p'])
})

async function commandSession() {
  const { json: command } = createTestTracker('workflow')
  await command('init')
  await command('thread-create', { parent: null, id: 't', title: 'Work', status: 'active' })
  return command
}

test('ready patches in parked threads are excluded until the thread resumes', async () => {
  const command = await commandSession()
  await command('thread-create', { parent: null, id: 'park', title: 'Parked', status: 'parked' })
  await command('patch-create', { id: 'p', title: 'Patch', thread: 'park', status: 'ready' })
  await command('patch-create', { id: 'q', title: 'Independent', thread: 't', status: 'ready' })
  expect(
    (await command('status', '--view', 'actionable', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['q'])
  await command('thread-update', 'park', { status: 'active' })
  expect(
    (await command('status', '--view', 'actionable', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['p', 'q'])
})

test('a patch with requested changes is actionable but does not unblock its dependent', async () => {
  const command = await commandSession()
  await command(
    'patch-create',
    { id: 'p', title: 'Patch', thread: 't', status: 'ready' },
  )
  await command(
    'patch-create',
    { id: 'd', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['p'] },
  )
  const revision = 'a'.repeat(40)
  const tuicrPath = '/tmp/review.json'
  const opened = await command(
    'review-set',
    'p',
    {
      state: 'open',
      worktree: '/tmp/work',
      branch: 'feature',
      checks: 'passed',
      next: 'Await feedback',
      revision,
      tuicrPath,
      window: 's:1 review',
    },
  )
  expect((await command('status', '--view', 'actionable', '--json')).patches).toEqual([])
  await command(
    'review-complete',
    'p',
    {
      handoffId: opened.patches[0].review.handoffId,
      revision,
      tuicrPath,
      outcome: 'changes-requested',
      next: 'Fix findings',
    },
  )
  expect(
    (await command('status', '--view', 'actionable', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['p'])
  expect((await command('status', '--view', 'attention', '--json')).patches).toEqual([])
})

test('a technical review preparation blocker does not ask for human attention', async () => {
  const command = await commandSession()
  await command(
    'patch-create',
    { id: 'p', title: 'Patch', thread: 't', status: 'ready' },
  )
  await command(
    'review-set',
    'p',
    {
      state: 'blocked',
      worktree: '/tmp/work',
      branch: 'feature',
      checks: 'pending',
      next: 'Retry',
      reason: 'Tool unavailable',
    },
  )
  expect((await command('status', '--view', 'attention', '--json')).patches).toEqual([])
  expect((await command('status', '--view', 'actionable', '--json')).patches).toEqual([])
  expect((await command('show')).patches[0].review).toMatchObject({
    state: 'blocked',
    reason: 'Tool unavailable',
  })
})

test('a human-review patch with changes requested becomes actionable', async () => {
  const command = await commandSession()
  await command('patch-create', {
    id: 'p',
    title: 'Patch',
    thread: 't',
    status: 'ready',
    reviewMode: 'human',
  })
  const revision = 'b'.repeat(40)
  const tuicrPath = '/tmp/human-review.json'
  const opened = await command('review-set', 'p', {
    state: 'open',
    worktree: '/tmp/work',
    branch: 'feature',
    checks: 'passed',
    next: 'Await feedback',
    revision,
    tuicrPath,
    window: 's:1 review',
  })
  const completed = await command('review-complete', 'p', {
    handoffId: opened.patches[0].review.handoffId,
    revision,
    tuicrPath,
    outcome: 'changes-requested',
    next: 'Fix findings',
  })
  expect(completed.patches[0].review).toMatchObject({
    state: 'completed',
    outcome: 'changes-requested',
  })
  expect(
    (await command('status', '--view', 'actionable', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['p'])
})

test('human review mode alone does not prevent a done dependency from releasing work', async () => {
  const command = await commandSession()
  await command('patch-create', {
    id: 'p',
    title: 'Patch',
    thread: 't',
    status: 'done',
    reviewMode: 'human',
  })
  await command('patch-create', {
    id: 'd',
    title: 'Dependent',
    thread: 't',
    status: 'ready',
    dependsOn: ['p'],
  })
  expect(
    (await command('status', '--view', 'actionable', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['d'])
  expect((await command('status', '--view', 'attention', '--json')).patches).toEqual([])
  expect((await command('show')).patches[0].review).toBeUndefined()
})

test('commented review waits without approving or releasing a dependent', async () => {
  const command = await commandSession()
  await command('patch-create', { id: 'p', title: 'Patch', thread: 't', status: 'ready' })
  await command('patch-create', {
    id: 'd',
    title: 'Dependent',
    thread: 't',
    status: 'ready',
    dependsOn: ['p'],
  })
  const revision = 'c'.repeat(40)
  const tuicrPath = '/tmp/review.json'
  const opened = await command('review-set', 'p', {
    state: 'open',
    worktree: '/tmp/work',
    branch: 'feature',
    checks: 'passed',
    next: 'Wait',
    revision,
    tuicrPath,
    window: 's:1 review',
  })
  expect(opened.patches[0].status).toBe('waiting')
  const completed = await command('review-complete', 'p', {
    handoffId: opened.patches[0].review.handoffId,
    revision,
    tuicrPath,
    outcome: 'commented',
    next: 'Consider feedback',
  })
  expect(completed.patches[0]).toMatchObject({
    status: 'waiting',
    review: { state: 'completed', outcome: 'commented' },
  })
  expect((await command('status', '--view', 'actionable', '--json')).patches).toEqual([])
  expect((await command('status', '--view', 'attention', '--json')).patches).toEqual([])
})
