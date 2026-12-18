import { join } from 'node:path'
import { expect, test } from 'vitest'
import { parseSnapshot } from '../model.js'
import { createSessionStore } from '../store.js'
import { createTestTracker } from './cli-harness.js'

async function statusSession(patches: object[], approved: string[] = []) {
  const { root, json } = createTestTracker('workflow')
  const store = createSessionStore(join(root, 'session-tracker'), 'workflow')
  await store.init(
    parseSnapshot({
      version: 1,
      focus: null,
      returnTo: [],
      threads: [{ id: 't', title: 'Work', status: 'active' }],
      patches,
      batch: { approved },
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
    { id: 'p', title: 'Patch', thread: 't', status: 'needs-review', review: blocked },
    { id: 'f', title: 'Feedback', thread: 't', status: 'needs-feedback', review: blocked },
    {
      id: 'h',
      title: 'Human',
      thread: 't',
      status: 'needs-review',
      review: { ...blocked, humanAction: 'Allow staging' },
    },
  ])
  expect(
    (await json('status', '--view', 'attention', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['f', 'h'])
  expect((await json('status', '--json')).patches).toMatchObject([
    { id: 'p', status: 'needs-review', review: { state: 'blocked', reason: 'Tool unavailable' } },
    { id: 'f', status: 'needs-feedback' },
    { id: 'h', status: 'needs-review', review: { humanAction: 'Allow staging' } },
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
    { id: 'p', title: 'Patch', thread: 't', status: 'agent-reviewed', review },
    { id: 'd', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['p'] },
  ], ['p', 'd'])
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
  await command('thread-create', { id: 't', title: 'Work', status: 'active' })
  return command
}

test('an agent-reviewed patch with requested changes is actionable but does not unblock its dependent', async () => {
  const command = await commandSession()
  await command(
    'patch-create',
    { id: 'p', title: 'Patch', thread: 't', status: 'agent-reviewed' },
  )
  await command(
    'patch-create',
    { id: 'd', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['p'] },
  )
  await command('batch-authorize', 'p')
  await command('batch-authorize', 'd')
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
    { id: 'p', title: 'Patch', thread: 't', status: 'needs-review' },
  )
  await command('batch-authorize', 'p')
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

test('a human-review patch with changes requested becomes actionable only with batch permission', async () => {
  const command = await commandSession()
  await command('patch-create', {
    id: 'p',
    title: 'Patch',
    thread: 't',
    status: 'human-review',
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
  expect((await command('status', '--view', 'actionable', '--json')).patches).toEqual([])
  await command('batch-authorize', 'p')
  expect(
    (await command('status', '--view', 'actionable', '--json')).patches.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['p'])
})
