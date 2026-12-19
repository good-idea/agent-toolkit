import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { refreshFooter, trackerEnv } from '../extensions/context.js'
import registerSessionTracker from '../extensions/index.js'
import { parseSnapshot } from '../model.js'
import { runProgram } from '../program.js'
import { createSessionStore } from '../store.js'

const directories: string[] = []

afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'tracker-footer-'))
  directories.push(dir)
  vi.stubEnv('PI_CODING_AGENT_DIR', dir)
  vi.stubEnv('PI_SESSION_ID', 'wrong-session')
  const statuses: Array<string | undefined> = []
  const ctx = {
    hasUI: true,
    sessionManager: { getSessionId: () => 'actual-session' },
    ui: {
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

test('footer reads the actual Pi session and counts batch and human attention', async () => {
  const { ctx, statuses, store } = await fixture()
  await store.init(
    parseSnapshot({
      version: 1,
      focus: 'main',
      returnTo: [],
      threads: [{ id: 'main', title: 'Main', status: 'active' }],
      patches: [
        { id: '01', title: 'Ready', thread: 'main', status: 'ready' },
        { id: '02', title: 'Waiting', thread: 'main', status: 'waiting', needsHuman: true },
        { id: '03', title: 'Feedback', thread: 'main', status: 'waiting', needsHuman: true },
        { id: '04', title: 'External', thread: 'main', status: 'waiting' },
        {
          id: '05',
          title: 'Planned human review',
          thread: 'main',
          status: 'ready',
          reviewMode: 'human',
        },
      ],
      batch: { approved: ['01'] },
    }),
    { type: 'init' },
  )
  expect(trackerEnv(ctx).PI_SESSION_ID).toBe('actual-session')
  await refreshFooter(ctx)
  expect(statuses).toEqual(['tracker: main | batch 1 | human 2'])
})

test('footer clears when the tracker is absent or cleared', async () => {
  const { ctx, statuses, store } = await fixture()
  await refreshFooter(ctx)
  await store.init(
    parseSnapshot({ version: 1, focus: null, returnTo: [], threads: [], patches: [] }),
    {
      type: 'init',
    },
  )
  await refreshFooter(ctx)
  await store.clear('actual-session')
  await refreshFooter(ctx)
  expect(statuses).toEqual([undefined, 'tracker: no focus | batch 0 | human 0', undefined])
})

test('footer does not wait for a held tracker lock', async () => {
  const { ctx, dir, statuses, store } = await fixture()
  await store.init(
    parseSnapshot({ version: 1, focus: null, returnTo: [], threads: [], patches: [] }),
    {
      type: 'init',
    },
  )
  await mkdir(join(dir, 'session-tracker', 'actual-session', 'session.lock'), { mode: 0o700 })
  await refreshFooter(ctx)
  expect(statuses).toEqual([undefined])
}, 1000)

test('settlement reflects external CLI initialization, focus changes and removal', async () => {
  const { emit, env, statuses, store } = await fixture()
  await emit('session_start')
  expect((await runProgram(['init'], env)).exitCode).toBe(0)
  expect(
    (await runProgram([
      'thread-create',
      '{"id":"work","title":"Work","status":"active"}',
    ], env)).exitCode,
  ).toBe(0)
  expect((await runProgram(['focus', 'work'], env)).exitCode).toBe(0)
  await emit('agent_settled')
  await store.clear('actual-session')
  await emit('agent_settled')
  expect(statuses).toEqual([undefined, 'tracker: work | batch 0 | human 0', undefined])
})

test('settlement restores the footer after transient lock contention', async () => {
  const { dir, emit, env, statuses } = await fixture()
  expect((await runProgram(['init'], env)).exitCode).toBe(0)
  const lock = join(dir, 'session-tracker', 'actual-session', 'session.lock')
  await mkdir(lock, { mode: 0o700 })
  await emit('session_start')
  await rm(lock, { recursive: true })
  await emit('agent_settled')
  expect(statuses).toEqual([undefined, 'tracker: no focus | batch 0 | human 0'])
}, 1000)
