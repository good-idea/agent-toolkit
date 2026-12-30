import type {
  ExtensionAPI,
  ExtensionContext,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent'
import { runProgram } from '@good-idea/session-tracker'
import { Value } from 'typebox/value'
import { afterEach, expect, test, vi } from 'vitest'
import registerTrackerTools from '../extensions/tools.js'
import { createTestTracker } from './cli-harness.js'

afterEach(() => vi.unstubAllEnvs())

/* Keep Pi's registration boundary, schema validation and real tracker storage. */
function setup(session = 's') {
  const tracker = createTestTracker(session)
  vi.stubEnv('PI_CODING_AGENT_DIR', tracker.root)
  vi.stubEnv('PI_SESSION_ID', 'ambient-must-not-win')
  const tools = new Map<string, ToolDefinition>()
  registerTrackerTools(
    {
      registerTool: (tool: ToolDefinition) => tools.set(tool.name, tool),
    } as unknown as ExtensionAPI,
  )
  let currentSession = session
  const ctx = {
    hasUI: true,
    sessionManager: { getSessionId: () => currentSession },
    ui: { setStatus: vi.fn() },
  } as unknown as ExtensionContext
  async function call(name: string, args: unknown) {
    const tool = tools.get(name)!
    if (!Value.Check(tool.parameters, args)) throw new Error('Invalid tool arguments')
    const result = await tool.execute('test', args, undefined, undefined, ctx as never)
    expect(Value.Check(tool.outputSchema!, result.structuredContent)).toBe(true)
    return result
  }
  return {
    ...tracker,
    tools,
    ctx,
    call,
    switchSession: (id: string) => {
      currentSession = id
    },
  }
}

test('tool mutations are visible to CLI and status uses current Pi identity', async () => {
  const tracker = setup('session-one')
  await expect(tracker.call('tracker_status', {})).rejects.toThrow()
  await tracker.call('tracker_init', { reason: 'begin' })
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: '01', title: 'Work', status: 'active' },
  })
  await tracker.call('tracker_work_item', {
    action: 'create',
    data: { id: '01a', title: 'WorkItem', thread: '01', status: 'ready' },
  })
  await tracker.call('tracker_focus', { action: 'set', id: '01' })
  const status = await tracker.call('tracker_status', { view: 'actionable' })
  expect(status.structuredContent).toMatchObject({
    result: { focus: '01', workItems: [{ id: '01a', status: 'ready' }] },
  })
  const cli = await runProgram(['show'], tracker.env)
  expect(JSON.parse(cli.stdout)).toMatchObject({
    focus: '01',
    workItems: [{ id: '01a', status: 'ready' }],
  })
  tracker.switchSession('session-two')
  await expect(tracker.call('tracker_status', { view: 'show' })).rejects.toThrow()
  await tracker.call('tracker_init', {})
  const other = await tracker.call('tracker_status', { view: 'show' })
  expect(other.structuredContent).toMatchObject({ result: { threads: [], workItems: [] } })
})

test('removed batch tool and view are unavailable at the tool boundary', async () => {
  const tracker = setup()
  expect(tracker.tools.has('tracker_batch')).toBe(false)
  await expect(tracker.call('tracker_status', { view: 'batch' })).rejects.toThrow(
    'Invalid tool arguments',
  )
})

test('invalid fields, unknown references and stale reviews do not change state', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  await expect(
    tracker.call('tracker_thread', {
      action: 'create',
      data: { parent: null, id: '01', title: 'x', status: 'bad' },
    }),
  ).rejects.toThrow()
  await expect(tracker.call('tracker_init', { sessionId: 'other' })).rejects.toThrow()
  await expect(
    tracker.call('tracker_work_item', {
      action: 'create',
      data: { id: 'p', title: 'x', thread: 'missing', status: 'ready' },
    }),
  ).rejects.toThrow()
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: 't', title: 'Thread', status: 'active' },
  })
  await tracker.call('tracker_work_item', {
    action: 'create',
    data: { id: 'p', title: 'WorkItem', thread: 't', status: 'ready' },
  })
  await expect(
    tracker.call('tracker_review', {
      action: 'complete',
      id: 'p',
      data: {
        handoffId: 'wrong',
        revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
        lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
        outcome: 'approved',
        next: 'Done',
      },
    }),
  ).rejects.toThrow('Stale')
  const snapshot = await tracker.json('show')
  expect(snapshot.workItems[0]).toMatchObject({ id: 'p', status: 'ready' })
  expect(snapshot.workItems[0].review).toBeUndefined()
})

test('review handoff and completion return the generated identity and persist approval', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: 't', title: 'Thread', status: 'active' },
  })
  await tracker.call('tracker_work_item', {
    action: 'create',
    data: { id: 'p', title: 'WorkItem', thread: 't', status: 'ready' },
  })
  const revision = `${'b'.repeat(40)}..${'a'.repeat(40)}`
  const lumiere = { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' }
  const opened = await tracker.call('tracker_review', {
    action: 'set',
    id: 'p',
    data: {
      state: 'open',
      worktree: '/tmp/work',
      branch: 'feature',
      revision,
      window: 'review',
      lumiere,
      checks: 'passed',
      next: 'wait',
    },
  })
  const output = opened.structuredContent as {
    result: { record: { review: { handoffId: string } } }
  }
  expect(output.result.record.review.handoffId).toMatch(/^[0-9a-f-]{36}$/)
  const schema = tracker.tools.get('tracker_review')!.outputSchema!
  const invalidReview = structuredClone(opened.structuredContent) as typeof output
  invalidReview.result.record.review.handoffId = 123 as unknown as string
  expect(Value.Check(schema, invalidReview)).toBe(false)
  const shown = await tracker.call('tracker_status', { view: 'show' })
  const invalidStatus = structuredClone(shown.structuredContent) as {
    result: { workItems: { status: string }[] }
  }
  invalidStatus.result.workItems[0]!.status = 'not-a-status'
  expect(Value.Check(tracker.tools.get('tracker_status')!.outputSchema!, invalidStatus)).toBe(false)
  await tracker.call('tracker_review', {
    action: 'complete',
    id: 'p',
    data: {
      handoffId: output.result.record.review.handoffId,
      revision,
      lumiere,
      outcome: 'approved',
      next: 'done',
    },
  })
  const snapshot = await tracker.json('show')
  expect(snapshot.workItems[0]).toMatchObject({
    status: 'done',
    review: { state: 'completed', outcome: 'approved' },
  })
})

test('updates and return focus change the shared snapshot and footer', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: 'a', title: 'A', status: 'active' },
  })
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: 'b', title: 'B', status: 'ready' },
  })
  await tracker.call('tracker_thread', {
    action: 'update',
    id: 'b',
    data: { status: 'active', next: 'Continue' },
  })
  await tracker.call('tracker_focus', { action: 'set', id: 'a' })
  await tracker.call('tracker_focus', { action: 'set', id: 'b' })
  await tracker.call('tracker_focus', { action: 'return' })
  await tracker.call('tracker_work_item', {
    action: 'create',
    data: { id: 'p', title: 'WorkItem', thread: 'b', status: 'ready' },
  })
  await tracker.call('tracker_work_item', {
    action: 'update',
    id: 'p',
    data: { status: 'active' },
  })
  const snapshot = await tracker.json('show')
  expect(snapshot).toMatchObject({
    focus: 'a',
    threads: [{ id: 'a' }, { id: 'b', status: 'active', next: 'Continue' }],
    workItems: [{ id: 'p', status: 'active' }],
  })
  expect(tracker.ctx.ui.setStatus).toHaveBeenLastCalledWith(
    'session-tracker',
    '● 1',
  )
})

test('tool parameters accept current statuses and reject legacy statuses for both record types', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  for (const status of ['ready', 'active', 'waiting', 'blocked', 'parked', 'done']) {
    await tracker.call('tracker_thread', {
      action: 'create',
      data: { parent: null, id: `t-${status}`, title: status, status },
    })
    await tracker.call('tracker_work_item', {
      action: 'create',
      data: { id: `p-${status}`, title: status, thread: `t-${status}`, status },
    })
  }
  for (const status of ['planned', 'planning', 'implementing', 'needs-review', 'approved']) {
    await expect(tracker.call('tracker_thread', {
      action: 'create',
      data: { parent: null, id: 'bad', title: 'Bad', status },
    })).rejects.toThrow()
    await expect(tracker.call('tracker_work_item', {
      action: 'create',
      data: { id: 'bad', title: 'Bad', thread: 't-ready', status },
    })).rejects.toThrow()
  }
})

test('tool marks explicit human waiting and clears the flag on leaving waiting', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: 't', title: 'Thread', status: 'active' },
  })
  await tracker.call('tracker_work_item', {
    action: 'create',
    data: { id: 'p', title: 'WorkItem', thread: 't', status: 'waiting', needsHuman: true },
  })
  expect((await tracker.json('status', '--view', 'attention', '--json')).workItems).toMatchObject([{
    id: 'p',
  }])
  await tracker.call('tracker_work_item', { action: 'update', id: 'p', data: { status: 'active' } })
  const workItem = (await tracker.json('show')).workItems[0]
  expect(workItem.status).toBe('active')
  expect(workItem.needsHuman).toBeUndefined()
  expect((await tracker.json('status', '--view', 'attention', '--json')).workItems).toEqual([])
})

test('worker and Lumiere handoff survive CLI recovery and require the exact viewer identity', async () => {
  const tracker = setup('worker-review')
  await tracker.call('tracker_init', {})
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: 't', title: 'Work', status: 'active' },
  })
  const worker = { delegationId: 'worker-1', sessionId: '123e4567-e89b-42d3-a456-426614174000' }
  await tracker.call('tracker_work_item', {
    action: 'create',
    data: { id: 'p', title: 'WorkItem', thread: 't', status: 'active', worker },
  })
  const revision = `${'a'.repeat(40)}..${'b'.repeat(40)}`
  const lumiere = { target: `commit:${'b'.repeat(40)}`, windowId: '@12', paneId: '%34' }
  const data = {
    state: 'open',
    worktree: '/repo',
    branch: 'branch',
    revision,
    window: 'review',
    lumiere,
    checks: 'passed',
    next: 'wait',
  }
  await tracker.call('tracker_review', { action: 'set', id: 'p', data })
  const saved = JSON.parse((await runProgram(['show'], tracker.env)).stdout).workItems[0]
  expect(saved).toMatchObject({ worker, review: { ...data, handoffId: expect.any(String) } })
  const completion = {
    handoffId: saved.review.handoffId,
    revision,
    lumiere,
    outcome: 'approved',
    next: 'done',
  }
  await expect(
    tracker.call('tracker_review', {
      action: 'complete',
      id: 'p',
      data: { ...completion, lumiere: { ...lumiere, paneId: '%35' } },
    }),
  ).rejects.toThrow(/mismatched/)
  await tracker.call('tracker_review', { action: 'complete', id: 'p', data: completion })
  await tracker.call('tracker_work_item', {
    action: 'update',
    id: 'p',
    data: { status: 'active', worker: null },
  })
  const recovered = JSON.parse((await runProgram(['show'], tracker.env)).stdout).workItems[0]
  expect(recovered.worker).toBeUndefined()
  expect(recovered.review).toMatchObject({
    state: 'superseded',
    previous: { state: 'completed', lumiere },
  })
})

test('Lumiere rejects mixed targets and unpinned or mismatched ranges', async () => {
  const tracker = setup('invalid-lumiere')
  await tracker.call('tracker_init', {})
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { parent: null, id: 't', title: 'Work', status: 'active' },
  })
  await tracker.call('tracker_work_item', {
    action: 'create',
    data: { id: 'p', title: 'WorkItem', thread: 't', status: 'ready' },
  })
  const lumiere = { target: `commit:${'b'.repeat(40)}`, windowId: '@1', paneId: '%2' }
  const data = {
    state: 'open',
    worktree: '/repo',
    branch: 'b',
    revision: `${'a'.repeat(40)}..${'b'.repeat(40)}`,
    window: 'review',
    lumiere,
    checks: 'ok',
    next: 'wait',
  }
  for (
    const invalid of [
      { ...data, revision: 'b'.repeat(40) },
      { ...data, revision: `${'a'.repeat(64)}..${'b'.repeat(40)}` },
      { ...data, lumiere: { ...lumiere, target: `commit:${'c'.repeat(40)}` } },
      { ...data, lumiere: { ...lumiere, paneId: '2' } },
      { ...data, tuicrPath: '/review' },
    ]
  ) {
    await expect(tracker.call('tracker_review', { action: 'set', id: 'p', data: invalid })).rejects
      .toThrow()
  }
  await expect(
    tracker.call('tracker_work_item', {
      action: 'update',
      id: 'p',
      data: {
        worker: { delegationId: '../bad', sessionId: '123e4567-e89b-42d3-a456-426614174000' },
      },
    }),
  ).rejects.toThrow()
  const saved = JSON.parse((await runProgram(['show'], tracker.env)).stdout).workItems[0]
  expect(saved).not.toHaveProperty('review')
})

test('capturing a subtopic in another branch returns its generated ID without changing focus', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  await tracker.call('tracker_thread', {
    action: 'create',
    data: { title: 'Authentication', id: 'auth', parent: null },
  })
  await tracker.call('tracker_focus', { action: 'set', id: 'auth' })
  const root = await tracker.call('tracker_thread', {
    action: 'create',
    data: { title: 'Templates', parent: null },
  })
  const templates = (await tracker.json('show')).threads[1]
  expect(templates).toEqual({ id: expect.any(String), title: 'Templates', status: 'ready' })
  expect(root.structuredContent).toMatchObject({ result: { record: templates } })
  const child = await tracker.call('tracker_thread', {
    action: 'create',
    data: { title: 'Reset emails', parent: templates.id },
  })
  const saved = await tracker.json('show')
  expect(saved.threads[2]).toMatchObject({
    parent: templates.id,
    title: 'Reset emails',
    status: 'ready',
  })
  expect(child.structuredContent).toMatchObject({
    result: { focus: 'auth', returnTo: [], record: saved.threads[2] },
  })
  await tracker.call('tracker_thread', {
    action: 'update',
    id: saved.threads[2].id,
    data: { parent: null },
  })
  expect((await tracker.json('show')).threads[2]).not.toHaveProperty('parent')
})

test('native tool rejects implicit placement and historical origin fields', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  for (const data of [{ title: 'A' }, { title: 'B', parent: null, raisedDuring: 'a' }]) {
    await expect(tracker.call('tracker_thread', { action: 'create', data })).rejects.toThrow(
      'Invalid tool arguments',
    )
  }
  await expect(tracker.call('tracker_thread', {
    action: 'update',
    id: 'a',
    data: { raisedDuring: null },
  })).rejects.toThrow('Invalid tool arguments')
})

test('brief status bounds large plans and prioritizes human gates over completed history', async () => {
  const t = setup()
  await t.json('init')
  await t.json('thread-create', { parent: null, id: 'T', title: 'Design' })
  for (let i = 0; i < 18; i++) {
    await t.json('work-item-create', {
      thread: 'T',
      id: `W${i}`,
      title: i === 0 ? 'Finished history' : `Implementation ${i}`,
      status: i === 0 ? 'done' : 'active',
      next: 'x'.repeat(800),
    })
  }
  await t.json('work-item-create', {
    thread: 'T',
    id: 'gate',
    title: 'Approve design',
    status: 'waiting',
    needsHuman: true,
  })
  const response = await t.call('tracker_status', { view: 'brief' })
  const { summary, trackerVersion } =
    (response.structuredContent as { result: { summary: string; trackerVersion: string } }).result
  expect(summary).toContain('Approve design')
  expect(summary).not.toContain('Finished history')
  expect(summary.length).toBeLessThanOrEqual(2400)
  expect(trackerVersion).toMatch(/^\d+\.\d+\.\d+$/)
})

test('guidance tool and CLI share persistent review and lifecycle state', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  await tracker.call('tracker_guidance', {
    action: 'add',
    data: { text: 'Verify assumptions', scope: 'session', references: ['notes'] },
  })
  const added = await tracker.call('tracker_guidance', {
    action: 'add',
    data: { text: 'Stay focused', scope: 'session' },
  })
  expect(added.structuredContent).toMatchObject({ result: [{ id: 'g2' }] })
  let result = await runProgram(['guidance-list'], tracker.env)
  expect(JSON.parse(result.stdout)).toEqual([{
    id: 'g1',
    text: 'Verify assumptions',
    scope: 'session',
    references: ['notes'],
    status: 'active',
    reviewed: false,
  }, { id: 'g2', text: 'Stay focused', scope: 'session', status: 'active', reviewed: false }])
  result = await runProgram(['guidance-review', 'g1'], tracker.env)
  expect(result.exitCode).toBe(0)
  expect((await tracker.call('tracker_guidance', { action: 'list' })).structuredContent)
    .toMatchObject({ result: [{ id: 'g1', status: 'active', reviewed: true }, { id: 'g2' }] })
  await tracker.call('tracker_guidance', {
    action: 'update',
    id: 'g1',
    data: { text: 'Verify facts', clear: ['references'] },
  })
  expect(JSON.parse((await runProgram(['guidance-list'], tracker.env)).stdout)[0]).toMatchObject({
    text: 'Verify facts',
    reviewed: false,
  })
  expect(JSON.parse((await runProgram(['guidance-list'], tracker.env)).stdout)[0].references)
    .toBeUndefined()
  expect((await runProgram(['guidance-dismiss', 'g1'], tracker.env)).exitCode).toBe(0)
  await expect(tracker.call('tracker_guidance', { action: 'review', id: 'g1' })).rejects.toThrow()
  expect((await tracker.call('tracker_guidance', { action: 'list' })).structuredContent)
    .toMatchObject({ result: [{ status: 'dismissed' }, { id: 'g2' }] })
})

test('brief exposes exact active and unreviewed guidance counts without counting inactive entries', async () => {
  const tracker = setup()
  await tracker.call('tracker_init', {})
  for (const text of ['One', 'Two', 'Three']) {
    await tracker.call('tracker_guidance', { action: 'add', data: { text, scope: 'session' } })
  }
  await tracker.call('tracker_guidance', { action: 'review', id: 'g1' })
  await tracker.call('tracker_guidance', { action: 'supersede', id: 'g3' })
  const result = await tracker.call('tracker_status', { view: 'brief' })
  expect(result.structuredContent).toMatchObject({
    result: { guidanceCounts: { active: 2, unreviewed: 1 } },
  })
  const summary = (result.structuredContent as { result: { summary: string } }).result.summary
  expect(summary).toContain('One')
  expect(summary).toContain('Two')
  expect(summary).not.toContain('Three')
})
