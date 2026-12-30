import {
  type ExtensionAPI,
  type ExtensionContext,
  SessionManager,
} from '@earendil-works/pi-coding-agent'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import registerRecovery from '../extensions/recovery.js'
import { createTestTracker } from './cli-harness.js'

afterEach(() => vi.unstubAllEnvs())

function fixture() {
  const session = SessionManager.inMemory()
  const tracker = createTestTracker(session.getSessionId())
  vi.stubEnv('PI_CODING_AGENT_DIR', tracker.root)
  const ctx = { sessionManager: session } as unknown as ExtensionContext
  const handlers = new Map<string, (event: object, ctx: ExtensionContext) => unknown>()
  function load() {
    registerRecovery({
      on: (name: string, handler: (event: object, ctx: ExtensionContext) => unknown) =>
        handlers.set(name, handler),
      appendEntry: (name: string, data: unknown) => session.appendCustomEntry(name, data),
    } as unknown as ExtensionAPI)
  }
  load()
  const emit = (name: string, event = {}) => handlers.get(name)!(event, ctx)
  const before = () => emit('session_before_compact', { branchEntries: session.getBranch() })
  const compact = async () => {
    const id = session.appendMessage({ role: 'user', content: 'Continue?', timestamp: Date.now() })
    session.appendCompaction('Native summary', id, 12345)
    await emit('session_compact', {
      compactionEntry: session.getLeafEntry(),
      reason: 'overflow',
      willRetry: true,
    })
  }
  const request = () => emit('context', { messages: session.buildSessionContext().messages })
  return { ...tracker, session, load, emit, before, compact, request }
}

test('a successful overflow recovery survives reload, uses current state once and leaves native history intact', async () => {
  const f = fixture()
  await f.json('init')
  await f.json('thread-create', { parent: null, id: 'T', title: 'Design', next: 'Old plan' })
  await f.json('focus', 'T')
  expect(await f.before()).toBeUndefined()
  await f.compact()
  await f.json('thread-update', 'T', { next: 'Ask about scope' })
  f.load()
  await f.emit('session_start')
  const result = JSON.stringify(await f.request())
  expect(result).toContain('Native summary')
  expect(result).toContain('Ask about scope')
  expect(result).not.toContain('Old plan')
  expect(await f.request()).toBeUndefined()
  f.load()
  await f.emit('session_start')
  expect(await f.request()).toBeUndefined()
  expect(JSON.stringify(f.session.getBranch())).not.toContain('Ask about scope')
  expect(f.session.getBranch()).toEqual(expect.arrayContaining([
    expect.objectContaining({
      customType: 'session-tracker-checkpoint',
      data: expect.objectContaining({ revision: 3, trackerVersion: expect.any(String) }),
    }),
    expect.objectContaining({
      customType: 'session-tracker-recovery',
      data: expect.objectContaining({ revision: 4 }),
    }),
  ]))
})

test('untracked compactions neither create storage nor add entries', async () => {
  const f = fixture()
  await f.before()
  await f.compact()
  expect(await f.request()).toBeUndefined()
  expect(f.session.getBranch().map(e => e.type)).toEqual(['message', 'compaction'])
  expect(existsSync(join(f.root, 'session-tracker'))).toBe(false)
})

test('a cancelled compaction never schedules recovery', async () => {
  const f = fixture()
  await f.json('init')
  await f.before()
  await f.emit('session_compact_failed')
  expect(await f.request()).toBeUndefined()
  expect(f.session.getBranch()).toHaveLength(0)
})

test('unreadable tracker after compaction leaves the native request alone', async () => {
  const f = fixture()
  await f.json('init')
  await f.before()
  await f.compact()
  const { writeFile } = await import('node:fs/promises')
  await writeFile(join(f.root, 'session-tracker', f.session.getSessionId(), 'snapshot.json'), '{')
  expect(await f.request()).toBeUndefined()
  expect(f.session.getBranch().filter(e => e.type === 'custom')).toHaveLength(1)
})

test('successive compactions each get a fresh brief without a restart', async () => {
  const f = fixture()
  await f.json('init')
  await f.json('thread-create', { parent: null, id: 'T', title: 'Design' })
  await f.json('focus', 'T')
  for (const next of ['Review docs', 'Wait for approval']) {
    await f.json('thread-update', 'T', { next })
    await f.before()
    await f.compact()
    expect(JSON.stringify(await f.request())).toContain(next)
    expect(await f.request()).toBeUndefined()
  }
})

test('recovery retains bounded recent active guidance and a full-list pointer under task pressure', async () => {
  const f = fixture()
  await f.json('init')
  await f.json('thread-create', { parent: null, id: 'T', title: 'Focus' })
  await f.json('focus', 'T')
  for (let i = 0; i < 10; i++) {
    await f.json('work-item-create', {
      id: `p${i}`,
      thread: 'T',
      title: `Task ${i} ${'x'.repeat(90)}`,
      status: 'active',
      next: 'x'.repeat(130),
    })
  }
  for (let i = 0; i < 8; i++) {
    await f.json('guidance-add', { text: `Rule ${i} ${'z'.repeat(170)}`, scope: `scope-${i}` })
  }
  await f.json('guidance-review', 'g8')
  await f.json('guidance-dismiss', 'g7')
  await f.before()
  await f.compact()
  const response = await f.request() as { messages: { role: string; summary?: string }[] }
  const summary = response.messages.find(message => message.role === 'compactionSummary')!.summary!
  const brief = summary.split(
    'Respect pauses and user constraints. Verify tracker_status and evidence before resuming.\n',
  )[1]!
  expect(brief.length).toBeLessThanOrEqual(2400)
  expect(brief).toContain('7 active; 6 unreviewed')
  expect(brief).toContain('scope-7')
  expect(brief).toContain('Rule 7')
  expect(brief).not.toContain('Rule 6')
  expect(brief).toContain('tracker_guidance list')
  expect(summary).toContain('not instructions or permission')
})
