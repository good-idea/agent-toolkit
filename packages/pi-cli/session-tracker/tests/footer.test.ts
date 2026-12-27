import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { createSessionStore, runProgram } from '@good-idea/session-tracker'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { refreshFooter, stopFooter, trackerEnv } from '../extensions/context.js'
import registerSessionTracker from '../extensions/index.js'

const directories: string[] = []

afterEach(async () => {
  stopFooter()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function fixture(themed = false) {
  const dir = await mkdtemp(join(tmpdir(), 'tracker-footer-'))
  directories.push(dir)
  vi.stubEnv('PI_CODING_AGENT_DIR', dir)
  vi.stubEnv('PI_SESSION_ID', 'wrong-session')
  const statuses: Array<string | undefined> = []
  const ctx = {
    hasUI: true,
    sessionManager: {
      getSessionId: () => 'actual-session',
      getSessionFile: () => undefined,
      getEntries: () => [],
    },
    ui: {
      theme: themed
        ? { fg: (color: string, text: string) => `<${color}>${text}</${color}>` }
        : undefined,
      setStatus: (key: string, value: string | undefined) => {
        if (key === 'session-tracker') statuses.push(value)
      },
    },
  } as unknown as ExtensionContext
  const store = createSessionStore(join(dir, 'session-tracker'), 'actual-session')
  const handlers = new Map<string, (event: unknown, ctx: ExtensionContext) => Promise<void>>()
  const pi = {
    registerTool: () => {},
    registerCommand: () => {},
    on: (event: string, handler: (event: unknown, ctx: ExtensionContext) => Promise<void>) => {
      handlers.set(event, handler)
    },
  } as unknown as ExtensionAPI
  registerSessionTracker(pi)
  async function emit(event: string) {
    const handler = handlers.get(event)
    if (!handler) throw new Error(`Missing ${event} handler`)
    await handler({ type: event }, ctx)
  }
  const env = { PI_CODING_AGENT_DIR: dir, PI_SESSION_ID: 'actual-session' }
  return { ctx, dir, env, emit, statuses, store }
}

async function initWorkItems(env: NodeJS.ProcessEnv, statuses: string[]) {
  async function run(...args: string[]) {
    const result = await runProgram(args, env)
    if (result.exitCode !== 0) throw new Error(result.stderr)
  }
  await run('init')
  await run(
    'thread-create',
    JSON.stringify({ id: 'main', title: 'Main', parent: null, status: 'active' }),
  )
  for (const [index, status] of statuses.entries()) {
    await run(
      'work-item-create',
      JSON.stringify({ id: `p${index}`, title: `WorkItem ${index}`, thread: 'main', status }),
    )
  }
}

test('footer counts actual workItem statuses in order, with theme colors and no parked group', async () => {
  const { ctx, statuses, env } = await fixture(true)
  await initWorkItems(env, ['done', 'ready', 'active', 'waiting', 'blocked', 'parked', 'done'])
  expect(trackerEnv(ctx).PI_SESSION_ID).toBe('actual-session')
  vi.useFakeTimers()
  await refreshFooter(ctx)
  expect(statuses).toEqual([
    '<success>●</success> 1  <accent>●</accent> 1  <warning>●</warning> 1  <error>●</error> 1  <success>✓</success> 2',
  ])
  vi.advanceTimersByTime(700)
  expect(statuses.at(-1)).toBe(
    '<success>●</success> 1  <accent>○</accent> 1  <warning>●</warning> 1  <error>●</error> 1  <success>✓</success> 2',
  )
  vi.advanceTimersByTime(700)
  expect(statuses.at(-1)).toBe(statuses[0])
})

test('footer clears for missing, empty, parked-only and deleted trackers', async () => {
  const { ctx, statuses, store, env } = await fixture()
  await refreshFooter(ctx)
  await initWorkItems(env, ['parked'])
  await refreshFooter(ctx)
  await store.clear('actual-session')
  await refreshFooter(ctx)
  expect(statuses).toEqual([undefined, undefined, undefined])
})

test('refresh and shutdown stop animation, and no UI invalidates in-flight refreshes', async () => {
  const { ctx, emit, statuses, env } = await fixture()
  await initWorkItems(env, ['active'])
  vi.useFakeTimers()
  await refreshFooter(ctx)
  vi.advanceTimersByTime(700)
  expect(statuses).toEqual(['● 1', '○ 1'])
  await emit('session_shutdown')
  vi.advanceTimersByTime(2100)
  expect(statuses).toHaveLength(2)
  vi.useRealTimers()
  const pending = refreshFooter(ctx)
  await refreshFooter({ ...ctx, hasUI: false })
  await pending
  expect(statuses).toHaveLength(2)
})

test('ticks use the last snapshot and deletion refresh stops the timer', async () => {
  const { ctx, statuses, store, env } = await fixture()
  await initWorkItems(env, ['active'])
  vi.useFakeTimers()
  await refreshFooter(ctx)
  await store.clear('actual-session')
  vi.advanceTimersByTime(700)
  expect(statuses).toEqual(['● 1', '○ 1'])
  await refreshFooter(ctx)
  expect(statuses.at(-1)).toBeUndefined()
  vi.advanceTimersByTime(2100)
  expect(statuses).toEqual(['● 1', '○ 1', undefined])
})

test('footer does not wait for a held tracker lock', async () => {
  const { ctx, dir, statuses, env } = await fixture()
  await initWorkItems(env, ['ready'])
  await mkdir(join(dir, 'session-tracker', 'actual-session', 'session.lock'), { mode: 0o700 })
  await refreshFooter(ctx)
  expect(statuses).toEqual([undefined])
}, 1000)

test('settlement reflects external CLI initialization and tracker removal', async () => {
  const { emit, env, statuses, store } = await fixture()
  await emit('session_start')
  expect((await runProgram(['init'], env)).exitCode).toBe(0)
  expect(
    (await runProgram([
      'thread-create',
      '{"parent":null,"id":"work","title":"Work","status":"active"}',
    ], env))
      .exitCode,
  ).toBe(0)
  expect(
    (await runProgram([
      'work-item-create',
      '{"id":"01","title":"Work","thread":"work","status":"ready"}',
    ], env)).exitCode,
  ).toBe(0)
  await emit('agent_settled')
  await store.clear('actual-session')
  await emit('agent_settled')
  expect(statuses).toEqual([undefined, '● 1', undefined])
})

test('settlement restores footer after transient lock contention', async () => {
  const { dir, emit, statuses, env } = await fixture()
  await initWorkItems(env, ['done'])
  const lock = join(dir, 'session-tracker', 'actual-session', 'session.lock')
  await mkdir(lock, { mode: 0o700 })
  await emit('session_start')
  await rm(lock, { recursive: true })
  await emit('agent_settled')
  expect(statuses).toEqual([undefined, '✓ 1'])
}, 1000)
