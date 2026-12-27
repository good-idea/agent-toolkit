import {
  type ExtensionAPI,
  type ExtensionCommandContext,
  type ExtensionContext,
  SessionManager,
} from '@earendil-works/pi-coding-agent'
import { runProgram } from '@good-idea/session-tracker'
import { appendFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import registerTrackerCommand from '../extensions/command.js'
import createIdleNudges from '../extensions/nudge.js'

const directories: string[] = []
const threeMinutes = 180_000

afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

function runtime(sessionManager: SessionManager, hasUI = true) {
  const handlers = new Map<string, (event: { type: string }, ctx: ExtensionContext) => void>()
  const messages: Array<{ content: string; display?: boolean; triggerTurn?: boolean }> = []
  let idle = true
  let pending = false
  let handler: (input: string, ctx: ExtensionCommandContext) => Promise<void>
  const notices: string[] = []
  const ctx = {
    ui: { notify: (text: string) => notices.push(text) },
    hasUI,
    sessionManager,
    isIdle: () => idle,
    hasPendingMessages: () => pending,
  } as unknown as ExtensionContext
  const pi = {
    registerCommand: (_name: string, command: { handler: typeof handler }) => {
      handler = command.handler
    },
    on: (name: string, handler: (event: { type: string }, ctx: ExtensionContext) => void) => {
      handlers.set(name, handler)
    },
    appendEntry: (type: string, data: unknown) => sessionManager.appendCustomEntry(type, data),
    sendMessage: (
      message: { content: string; display?: boolean },
      options?: { triggerTurn?: boolean },
    ) => messages.push({ ...message, ...options }),
  } as unknown as ExtensionAPI
  const nudges = createIdleNudges(pi)
  registerTrackerCommand(pi, nudges.command)
  return {
    command: async (input: string) => {
      await handler(input, ctx as ExtensionCommandContext)
      return notices.at(-1)
    },
    start: () => nudges.start(ctx),
    settle: (aborted = false) => {
      idle = true
      nudges.settled(aborted, ctx)
    },
    begin: () => {
      idle = false
      handlers.get('before_agent_start')!({ type: 'before_agent_start' }, ctx)
    },
    setPending: (value: boolean) => {
      pending = value
    },
    stop: nudges.stop,
    messages,
  }
}

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'tracker-nudge-'))
  directories.push(dir)
  vi.stubEnv('PI_CODING_AGENT_DIR', dir)
  const project = join(dir, 'project')
  const sessionDir = join(dir, 'sessions', 'project')
  await mkdir(project)
  const main = SessionManager.create(project, sessionDir)
  const parent = runtime(main)
  const env = { PI_CODING_AGENT_DIR: dir, PI_SESSION_ID: main.getSessionId() }
  async function run(...args: string[]) {
    const result = await runProgram(args, env)
    if (result.exitCode !== 0) throw new Error(result.stderr)
  }
  await run('init')
  await run('thread-create', JSON.stringify({ parent: null, id: 'root', title: 'Root' }))
  const item = (id: string, fields: Record<string, unknown> = {}) =>
    run(
      'work-item-create',
      JSON.stringify({ id, title: id, thread: 'root', status: 'active', ...fields }),
    )
  const update = (id: string, fields: Record<string, unknown>) =>
    run('work-item-update', id, JSON.stringify(fields))
  return { dir, main, parent, item, update }
}

/* A check does real async file IO. Wait for it to rearm before asserting absence. */
async function tick(ms = threeMinutes) {
  await vi.advanceTimersByTimeAsync(ms)
  await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1))
}

test('nudges once on the three-minute idle check, and re-arms after an observed inactive state', async () => {
  const { parent, item, update } = await fixture()
  await item('12')
  await item('13', { status: 'waiting', needsHuman: true })
  await item('14', { dependsOn: ['13'] })
  vi.useFakeTimers()
  parent.start()
  await vi.advanceTimersByTimeAsync(179_999)
  expect(parent.messages).toEqual([])
  await tick(1)
  expect(parent.messages).toEqual([
    expect.objectContaining({
      content: expect.stringContaining('WorkItems 12 appear idle'),
      triggerTurn: true,
    }),
  ])
  // The turn induced by the nudge must not create another nudge loop.
  parent.begin()
  parent.settle()
  await tick()
  expect(parent.messages).toHaveLength(1)
  await update('12', { status: 'waiting' })
  await tick()
  await update('12', { status: 'active' })
  await tick()
  expect(parent.messages).toHaveLength(2)
  parent.stop()
})

test('requires a quiet settled marker, not just a stale log; ignores missing and partial logs', async () => {
  const { parent, item, dir } = await fixture()
  const other = join(dir, 'other-project')
  await mkdir(other)
  const worker = SessionManager.create(other, join(dir, 'sessions', 'other-project'))
  const interrupted = SessionManager.create(other, join(dir, 'sessions', 'other-project'))
  const child = runtime(worker, false)
  const second = runtime(interrupted, false)
  await item('21', { worker: { delegationId: 'one', sessionId: worker.getSessionId() } })
  await item('22', { worker: { delegationId: 'two', sessionId: interrupted.getSessionId() } })
  await item('23', {
    worker: { delegationId: 'unknown', sessionId: '57f18560-df65-40cb-888f-dc2c9afe4cf6' },
  })

  vi.useFakeTimers({ now: Date.now() + 5_000 })
  for (const manager of [worker, interrupted]) {
    manager.appendMessage({
      role: 'user',
      content: 'Implement assigned work',
      timestamp: Date.now(),
    })
  }
  child.begin()
  second.begin()
  second.settle()
  await appendFile(interrupted.getSessionFile()!, '{"type":"message"')

  parent.start()
  await tick()
  expect(parent.messages).toEqual([])
  child.settle()
  // A prompt past the settlement boundary invalidates the marker even if the
  // worker hasn't yet logged a new running marker.
  worker.appendMessage({ role: 'user', content: 'Recheck before reporting', timestamp: Date.now() })
  await tick()
  expect(parent.messages).toEqual([])
  child.begin()
  child.settle()
  // Restart the parent's idle window at the same instant as settlement.
  parent.begin()
  parent.settle()
  await tick()
  expect(parent.messages.map(message => message.content)).toEqual([
    expect.stringContaining('WorkItems 21 appear idle'),
  ])
  parent.stop()
})

test('does not dispatch while parent is running, has queued input, was aborted, or has shut down', async () => {
  const { parent, item, main } = await fixture()
  await item('31')
  vi.useFakeTimers()
  parent.start()
  parent.begin()
  await vi.advanceTimersByTimeAsync(threeMinutes * 2)
  expect(parent.messages).toEqual([])
  parent.settle()
  parent.setPending(true)
  await tick()
  expect(parent.messages).toEqual([])
  parent.setPending(false)
  parent.begin()
  parent.settle(true)
  await vi.advanceTimersByTimeAsync(threeMinutes * 2)
  expect(parent.messages).toEqual([])
  // A runtime reload must not pick up and continue an explicitly aborted run.
  parent.stop()
  const reopened = runtime(main)
  reopened.start()
  expect(vi.getTimerCount()).toBe(0)
  reopened.begin()
  reopened.settle()
  reopened.stop()
  await vi.advanceTimersByTimeAsync(threeMinutes * 2)
  expect(reopened.messages).toEqual([])
})

test('nudge off cancels pending checks and survives resume until explicitly re-enabled', async () => {
  const { parent, main, item } = await fixture()
  // Pi persists session entries only once a conversation exists.
  main.appendMessage({ role: 'user', content: 'Track this work', timestamp: Date.now() })
  await item('41')
  vi.useFakeTimers()
  parent.start()
  expect(await parent.command('nudge status')).toMatch(/\bon\b/)
  await vi.advanceTimersByTimeAsync(threeMinutes - 1)
  await parent.command('nudge off')
  expect(vi.getTimerCount()).toBe(0)
  parent.begin()
  parent.settle()
  parent.stop()

  const resumed = runtime(SessionManager.open(main.getSessionFile()!))
  resumed.start()
  expect(await resumed.command('nudge on extra')).toMatch(/Usage/)
  expect(await resumed.command('nudge status')).toMatch(/off\b/)
  expect(vi.getTimerCount()).toBe(0)
  await resumed.command('nudge on')
  await tick()
  expect(resumed.messages).toHaveLength(1)
  resumed.stop()
  const reopened = runtime(SessionManager.open(main.getSessionFile()!))
  reopened.start()
  expect(await reopened.command('nudge status')).toMatch(/\bon\b/)
  reopened.stop()
})
