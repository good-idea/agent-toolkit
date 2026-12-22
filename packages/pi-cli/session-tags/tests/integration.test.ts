import {
  type ExtensionAPI,
  type ExtensionContext,
  type ExtensionToolContext,
  SessionManager,
  type ToolDefinition,
} from '@earendil-works/pi-coding-agent'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sessionTags from '../extensions/index.js'
import * as config from '../src/config.js'
import * as inheritance from '../src/inheritance.js'

let root: string
const shutdowns: (() => Promise<void>)[] = []
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tag-integration-'))
  vi.stubEnv('PI_CODING_AGENT_DIR', join(root, 'personal'))
  vi.stubEnv('PI_SESSION_TAGS', '')
  await mkdir(join(root, 'personal'))
})
afterEach(async () => {
  for (const shutdown of shutdowns.splice(0)) await shutdown()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(root, { recursive: true, force: true })
})
async function workspace(name: string, tags: string[] = []) {
  const cwd = join(root, name)
  await mkdir(join(cwd, '.pi'), { recursive: true })
  await writeFile(
    join(cwd, '.pi/session-settings.json'),
    JSON.stringify({ tags, allowUnattendedAdditions: true }),
  )
  return cwd
}
async function authorize(value = true) {
  await writeFile(
    join(root, 'personal/session-settings.json'),
    JSON.stringify({
      allowUnattendedAdditions: value,
      tags: ['never-default'],
    }),
  )
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

// A narrow runtime double: real SessionManager handles every append/tree/context/file effect.
// Only registration, current-session routing, bus, and mode-specific UI are substituted.
function runtime(
  manager: SessionManager,
  cwd: string,
  mode: ExtensionContext['mode'] = 'print',
) {
  const handlers = new Map<
    string,
    (event: unknown, ctx: ExtensionContext) => Promise<unknown>
  >()
  const emitter = new EventEmitter()
  const bus = {
    on(channel: string, handler: (data: unknown) => void) {
      emitter.on(channel, handler)
      return () => {
        emitter.off(channel, handler)
      }
    },
    emit(channel: string, data: unknown) {
      emitter.emit(channel, data)
    },
  }
  let tool!: ToolDefinition
  let currentManager = manager
  let tools = ['session_tags']
  let contextInvalid = false
  const confirm = vi.fn<ExtensionContext['ui']['confirm']>(async () => false)
  const notify = vi.fn()
  const context = () =>
    ({
      cwd,
      mode,
      get hasUI() {
        if (contextInvalid) throw new Error('secret-canary: disposed context')
        return mode === 'tui' || mode === 'rpc'
      },
      get sessionManager() {
        if (contextInvalid) throw new Error('secret-canary: disposed context')
        return currentManager
      },
      ui: { confirm, notify },
      signal: undefined,
    }) as unknown as ExtensionToolContext
  const api = {
    on(
      event: string,
      handler: (event: unknown, ctx: ExtensionContext) => Promise<unknown>,
    ) {
      handlers.set(event, handler)
      return () => {
        handlers.delete(event)
      }
    },
    registerTool(definition: ToolDefinition) {
      tool = definition
    },
    appendEntry(customType: string, data: unknown) {
      currentManager.appendCustomEntry(customType, data)
    },
    getActiveTools() {
      return [...tools]
    },
    events: bus,
  } as unknown as ExtensionAPI
  sessionTags(api)
  const emit = async (type: string, fields = {}) =>
    handlers.get(type)?.({ type, ...fields }, context())
  shutdowns.push(async () => {
    await emit('session_shutdown', { reason: 'quit' })
  })
  return {
    start: () => emit('session_start', { reason: 'startup' }),
    emit,
    bus,
    confirm,
    notify,
    tool: () => tool,
    invalidateContext: () => {
      contextInvalid = true
    },
    setTools: (names: string[]) => {
      tools = names
    },
    switchTo: async (next: SessionManager) => {
      currentManager = next
      await emit('session_start', { reason: 'resume' })
    },
    call: (action: string, tags?: unknown, signal?: AbortSignal) =>
      tool.execute(
        'call',
        { action, ...(tags === undefined ? {} : { tags }) },
        signal,
        undefined,
        context(),
      ),
  }
}
function expectResult(
  result: Awaited<ReturnType<ToolDefinition['execute']>>,
  expected: { sessionId: string; tags: string[]; changed: boolean },
) {
  expect(result.details).toEqual(expected)
  expect(result.structuredContent).toEqual(expected)
  expect(result.content).toEqual([{ type: 'text', text: expect.any(String) }])
  const content = result.content[0]
  if (content.type !== 'text') throw new Error('Expected text result')
  expect(JSON.parse(content.text)).toEqual(expected)
}

function saved(manager: SessionManager) {
  return manager
    .getEntries()
    .filter((entry) => entry.type === 'custom')
    .map((entry) => entry.data)
}

describe('automatic initialization and real session persistence', () => {
  it('initializes before the first turn and excludes custom entries from actual model context', async () => {
    const cwd = await workspace('project', ['project'])
    await writeFile(
      join(cwd, '.env'),
      'SECRET=secret-canary\nPI_SESSION_TAGS=local',
    )
    vi.stubEnv('PI_SESSION_TAGS', 'process')
    const manager = SessionManager.inMemory(cwd)
    const app = runtime(manager, cwd)
    await app.start()
    expect(saved(manager)).toEqual([
      { version: 1, tags: ['project', 'local', 'process'] },
    ])
    expect(manager.buildSessionContext().messages).toEqual([])
    expect((await app.call('inspect')).structuredContent).toEqual({
      sessionId: manager.getSessionId(),
      tags: ['project', 'local', 'process'],
      changed: false,
    })
    expect(JSON.stringify(manager.getEntries())).not.toContain('secret-canary')
    expect(process.env.SECRET).not.toBe('secret-canary')
  })
  it('does not promise a transcript until conversation flush, then restores intentional empty state', async () => {
    const cwd = await workspace('persisted', ['default'])
    const manager = SessionManager.create(cwd, join(root, 'sessions'))
    const app = runtime(manager, cwd, 'tui')
    await app.start()
    const file = manager.getSessionFile()!
    expect(existsSync(file)).toBe(false)
    app.confirm.mockResolvedValue(true)
    await app.call('replace', [])
    expect(existsSync(file)).toBe(false)
    manager.appendMessage({
      role: 'user',
      content: 'Conversation flush',
      timestamp: 1,
    })
    expect(existsSync(file)).toBe(true)
    expect(await readFile(file, 'utf8')).toContain('agent-toolkit.session-tags')
    const reopened = SessionManager.open(file)
    await app.switchTo(reopened)
    expect((await app.call('inspect')).structuredContent).toMatchObject({
      tags: [],
    })
    expect(saved(reopened)).toHaveLength(2)
  })
  it.each([
    { name: 'saved empty state', data: { version: 1, tags: [] }, tags: [] },
    {
      name: 'saved nonempty state',
      data: { version: 1, tags: ['external'] },
      tags: ['external'],
    },
  ])(
    'preserves $name appended while initialization awaits defaults',
    async ({ data, tags }) => {
      const cwd = await workspace('concurrent-init', ['default'])
      const manager = SessionManager.inMemory(cwd)
      const readEntered = deferred<void>()
      const finishRead = deferred<void>()
      const readDefaults = config.readDefaultTags
      vi.spyOn(config, 'readDefaultTags').mockImplementationOnce(
        async (options) => {
          const defaults = await readDefaults(options)
          readEntered.resolve()
          await finishRead.promise
          return defaults
        },
      )
      const app = runtime(manager, cwd)
      const starting = app.start()
      await readEntered.promise
      manager.appendCustomEntry('agent-toolkit.session-tags', data)
      finishRead.resolve()
      await starting
      expect(saved(manager)).toEqual([data])
      expect((await app.call('inspect')).structuredContent).toMatchObject({
        tags,
      })
      const childCwd = await workspace('concurrent-child')
      const childManager = SessionManager.inMemory(childCwd)
      app.bus.emit('subagents:child:session-created', {
        sessionId: childManager.getSessionId(),
        parentSessionId: manager.getSessionId(),
      })
      const child = runtime(childManager, childCwd)
      await child.start()
      expect(saved(childManager)).toEqual([{ version: 1, tags }])
    },
  )
  it('rejects invalid metadata appended during defaults IO without overwriting it or publishing defaults', async () => {
    const cwd = await workspace('invalid-concurrent-init', ['default'])
    const manager = SessionManager.inMemory(cwd)
    const readEntered = deferred<void>()
    const finishRead = deferred<void>()
    const readDefaults = config.readDefaultTags
    vi.spyOn(config, 'readDefaultTags').mockImplementationOnce(
      async (options) => {
        const defaults = await readDefaults(options)
        readEntered.resolve()
        await finishRead.promise
        return defaults
      },
    )
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = runtime(manager, cwd)
    const starting = app.start()
    await readEntered.promise
    const invalid = { version: 99, tags: ['secret-canary'] }
    manager.appendCustomEntry('agent-toolkit.session-tags', invalid)
    finishRead.resolve()
    await starting
    await expect(app.call('inspect')).rejects.toThrow('invalid')
    expect(saved(manager)).toEqual([invalid])
    const childCwd = await workspace('invalid-init-child')
    const childManager = SessionManager.inMemory(childCwd)
    app.bus.emit('subagents:child:session-created', {
      sessionId: childManager.getSessionId(),
      parentSessionId: manager.getSessionId(),
    })
    const child = runtime(childManager, childCwd)
    await child.start()
    expect(saved(childManager)).toEqual([{ version: 1, tags: [] }])
    expect(stderr.mock.calls.flat().join(' ')).toContain(
      'parent session state is unavailable',
    )
    expect(stderr.mock.calls.flat().join(' ')).not.toContain('secret-canary')
  })
  it.each([
    {
      name: 'saved empty state',
      data: { version: 1, tags: [] },
      invalid: false,
    },
    {
      name: 'invalid latest metadata',
      data: { version: 99, tags: ['metadata-canary'] },
      invalid: true,
    },
  ])(
    'rechecks $name when the concurrent defaults read rejects',
    async ({ data, invalid }) => {
      const cwd = await workspace('rejected-concurrent-init')
      await writeFile(join(cwd, '.pi/session-settings.json'), '{config-canary')
      const manager = SessionManager.inMemory(cwd)
      const readFailed = deferred<void>()
      const finishRead = deferred<void>()
      const readDefaults = config.readDefaultTags
      vi.spyOn(config, 'readDefaultTags').mockImplementationOnce(
        async (options) => {
          try {
            return await readDefaults(options)
          } catch (error) {
            readFailed.resolve()
            await finishRead.promise
            throw error
          }
        },
      )
      const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
      const app = runtime(manager, cwd)
      const starting = app.start()
      await readFailed.promise
      manager.appendCustomEntry('agent-toolkit.session-tags', data)
      finishRead.resolve()
      await starting
      expect(saved(manager)).toEqual([data])
      if (invalid) {
        await expect(app.call('inspect')).rejects.toThrow(
          'Saved session tagging state is invalid',
        )
      } else {
        expect((await app.call('inspect')).structuredContent).toMatchObject({
          tags: [],
        })
        expect(stderr).not.toHaveBeenCalled()
      }
      const childCwd = await workspace('rejected-init-child')
      const childManager = SessionManager.inMemory(childCwd)
      app.bus.emit('subagents:child:session-created', {
        sessionId: childManager.getSessionId(),
        parentSessionId: manager.getSessionId(),
      })
      const child = runtime(childManager, childCwd)
      await child.start()
      expect(saved(childManager)).toEqual([{ version: 1, tags: [] }])
      if (invalid) {
        expect(stderr.mock.calls.flat().join(' ')).toContain(
          'parent session state is unavailable',
        )
      } else expect(stderr).not.toHaveBeenCalled() // Saved [] was published, not treated as missing.
      expect(stderr.mock.calls.flat().join(' ')).not.toMatch(
        /config-canary|metadata-canary/,
      )
    },
  )
  it('keeps malformed defaults unavailable when no authoritative metadata was appended', async () => {
    const cwd = await workspace('absent-malformed-init')
    await writeFile(join(cwd, '.pi/session-settings.json'), '{config-canary')
    const manager = SessionManager.inMemory(cwd)
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = runtime(manager, cwd)
    await app.start()
    await expect(app.call('inspect')).rejects.toThrow(
      'Unable to read valid session tagging configuration (project)',
    )
    expect(saved(manager)).toEqual([])
    expect(stderr.mock.calls.flat().join(' ')).toContain(
      'configuration (project)',
    )
    expect(stderr.mock.calls.flat().join(' ')).not.toContain('config-canary')
  })
  it('latest append wins after tree navigation, reload, and session switching', async () => {
    const cwd = await workspace('branches', ['default'])
    const manager = SessionManager.inMemory(cwd)
    const app = runtime(manager, cwd, 'rpc')
    await app.start()
    const rootEntry = manager.getLeafId()!
    app.confirm.mockResolvedValue(true)
    await app.call('add', ['other-branch'])
    manager.branch(rootEntry)
    await app.emit('session_tree')
    expect((await app.call('inspect')).structuredContent).toMatchObject({
      tags: ['default', 'other-branch'],
    })
    const other = SessionManager.inMemory(cwd)
    other.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['different'],
    })
    await app.switchTo(other)
    expect((await app.call('inspect')).structuredContent).toMatchObject({
      tags: ['different'],
    })
    await app.switchTo(manager)
    await app.emit('session_shutdown')
    await app.start()
    expect((await app.call('inspect')).structuredContent).toMatchObject({
      tags: ['default', 'other-branch'],
    })
  })
  it('preserves actual cloned/forked copied state, but initializes defaults when a fork copied none', async () => {
    const cwd = await workspace('forks', ['default'])
    const manager = SessionManager.create(cwd, join(root, 'sessions'))
    const beforeTags = manager.appendMessage({
      role: 'user',
      content: 'Before tags',
      timestamp: 1,
    })
    const app = runtime(manager, cwd, 'tui')
    await app.start()
    app.confirm.mockResolvedValue(true)
    await app.call('replace', [])
    const source = manager.getSessionFile()!
    const fullFork = SessionManager.forkFrom(source, cwd, join(root, 'forked'))
    await app.switchTo(fullFork)
    expect((await app.call('inspect')).structuredContent).toMatchObject({
      tags: [],
    })
    fullFork.createBranchedSession(fullFork.getLeafId()!) // /clone uses active branch copying
    await app.switchTo(fullFork)
    expect((await app.call('inspect')).structuredContent).toMatchObject({
      tags: [],
    })
    manager.createBranchedSession(beforeTags)
    await app.switchTo(manager)
    expect((await app.call('inspect')).structuredContent).toMatchObject({
      tags: ['default'],
    })
  })
  it('rejects invalid latest metadata without resurrecting defaults or claiming successful inspection', async () => {
    const cwd = await workspace('invalid', ['default'])
    const manager = SessionManager.inMemory(cwd)
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['old'],
    })
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 99,
      tags: ['secret-canary'],
    })
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = runtime(manager, cwd)
    await app.start()
    await expect(app.call('inspect')).rejects.toThrow('invalid')
    expect(saved(manager)).toHaveLength(2)
    expect(JSON.stringify(stderr.mock.calls)).not.toContain('secret-canary')
    expect(stderr).toHaveBeenCalled()
  })
})

describe('agent permissions, queues, and cancellation', () => {
  it.each(['tui', 'rpc'] as const)(
    'requires affirmative confirmation in %s even for project-authorized additions',
    async (mode) => {
      const cwd = await workspace(mode, ['existing'])
      const manager = SessionManager.inMemory(cwd)
      const app = runtime(manager, cwd, mode)
      await app.start()
      await expect(app.call('add', ['denied'])).rejects.toThrow('not approved')
      expect(JSON.parse(app.confirm.mock.calls[0][1])).toEqual({
        action: 'add',
        before: ['existing'],
        after: ['existing', 'denied'],
      })
      expect(saved(manager)).toHaveLength(1)
      app.confirm.mockResolvedValue(true)
      expectResult(await app.call('add', [' whole string ', 'whole string']), {
        sessionId: manager.getSessionId(),
        tags: ['existing', 'whole string'],
        changed: true,
      })
      expect(JSON.parse(app.confirm.mock.calls[1][1])).toEqual({
        action: 'add',
        before: ['existing'],
        after: ['existing', 'whole string'],
      })
      expect(saved(manager).at(-1)).toEqual({
        version: 1,
        tags: ['existing', 'whole string'],
      })
    },
  )
  it.each(['print', 'json'] as const)(
    'rejects missing UI in %s; only explicit personal additions may be unattended',
    async (mode) => {
      const cwd = await workspace(mode, ['existing'])
      const manager = SessionManager.inMemory(cwd)
      const app = runtime(manager, cwd, mode)
      await app.start()
      await expect(app.call('add', ['blocked'])).rejects.toThrow('no UI')
      await expect(app.call('add', ['existing'])).rejects.toThrow('no UI')
      expect(saved(manager)).toEqual([{ version: 1, tags: ['existing'] }])
      await authorize()
      expectResult(await app.call('add', ['allowed']), {
        sessionId: manager.getSessionId(),
        tags: ['existing', 'allowed'],
        changed: true,
      })
      await expect(app.call('remove', ['missing'])).rejects.toThrow('no UI')
      await expect(
        app.call('replace', ['existing', 'allowed']),
      ).rejects.toThrow('no UI')
      await expect(app.call('remove', ['existing'])).rejects.toThrow('no UI')
      await expect(app.call('replace', [])).rejects.toThrow('no UI')
      expect(saved(manager).at(-1)).toEqual({
        version: 1,
        tags: ['existing', 'allowed'],
      })
      expect(app.confirm).not.toHaveBeenCalled()
      await authorize(false)
      await expect(app.call('add', ['revoked'])).rejects.toThrow('no UI')
    },
  )
  it('fails closed on malformed personal authorization without leaking parser contents', async () => {
    const cwd = await workspace('malformed')
    const manager = SessionManager.inMemory(cwd)
    const app = runtime(manager, cwd, 'tui')
    await app.start()
    await writeFile(
      join(root, 'personal/session-settings.json'),
      '{secret-canary',
    )
    await expect(app.call('add', ['no'])).rejects.toThrow(
      'configuration (personal)',
    )
    expect(saved(manager)).toHaveLength(1)
  })
  it('requires whole arrays, confirms remove/replace despite authorized additions, and saves []', async () => {
    const cwd = await workspace('actions', ['one', 'two'])
    const manager = SessionManager.inMemory(cwd)
    const app = runtime(manager, cwd, 'tui')
    await app.start()
    await authorize()
    for (const tags of [undefined, 'one', [1]]) {
      await expect(app.call('add', tags)).rejects.toThrow('array')
    }
    await expect(app.call('remove', ['one'])).rejects.toThrow('not approved')
    app.confirm.mockResolvedValue(true)
    expectResult(await app.call('remove', ['one']), {
      sessionId: manager.getSessionId(),
      tags: ['two'],
      changed: true,
    })
    expectResult(
      await app.call('replace', [' opaque,comma ', 'opaque,comma']),
      {
        sessionId: manager.getSessionId(),
        tags: ['opaque,comma'],
        changed: true,
      },
    )
    expectResult(await app.call('replace', []), {
      sessionId: manager.getSessionId(),
      tags: [],
      changed: true,
    })
    expect(app.confirm.mock.calls.map((call) => JSON.parse(call[1]))).toEqual([
      { action: 'remove', before: ['one', 'two'], after: ['two'] },
      { action: 'remove', before: ['one', 'two'], after: ['two'] },
      { action: 'replace', before: ['two'], after: ['opaque,comma'] },
      { action: 'replace', before: ['opaque,comma'], after: [] },
    ])
    expect(saved(manager)).toEqual([
      { version: 1, tags: ['one', 'two'] },
      { version: 1, tags: ['two'] },
      { version: 1, tags: ['opaque,comma'] },
      { version: 1, tags: [] },
    ])
    expect(app.confirm).toHaveBeenCalledTimes(4)
  })
  it.each([
    { action: 'add', tags: [' existing ', 'existing'] },
    { action: 'remove', tags: ['missing'] },
    { action: 'replace', tags: [' existing ', 'existing'] },
  ])(
    'requires approval even for a no-op $action and reports changed:false',
    async ({ action, tags }) => {
      const cwd = await workspace('no-op', ['existing'])
      const manager = SessionManager.inMemory(cwd)
      const app = runtime(manager, cwd, 'tui')
      await app.start()
      await expect(app.call(action, tags)).rejects.toThrow('not approved')
      expect(saved(manager)).toEqual([{ version: 1, tags: ['existing'] }])
      expect(JSON.parse(app.confirm.mock.calls[0][1])).toEqual({
        action,
        before: ['existing'],
        after: ['existing'],
      })
      app.confirm.mockResolvedValue(true)
      expectResult(await app.call(action, tags), {
        sessionId: manager.getSessionId(),
        tags: ['existing'],
        changed: false,
      })
      expectResult(await app.call('inspect'), {
        sessionId: manager.getSessionId(),
        tags: ['existing'],
        changed: false,
      })
      expect(app.confirm).toHaveBeenCalledTimes(2)

      await authorize()
      app.confirm.mockResolvedValue(false)
      if (action === 'add') {
        expectResult(await app.call(action, tags), {
          sessionId: manager.getSessionId(),
          tags: ['existing'],
          changed: false,
        })
        expect(app.confirm).toHaveBeenCalledTimes(2)
      } else {
        const beforeDenied = saved(manager)
        await expect(app.call(action, tags)).rejects.toThrow('not approved')
        expect(saved(manager)).toEqual(beforeDenied)
        expect(app.confirm).toHaveBeenCalledTimes(3)
      }
    },
  )
  it('serializes parallel calls including the entire confirmation, avoiding lost updates', async () => {
    const cwd = await workspace('queue', ['initial'])
    const manager = SessionManager.inMemory(cwd)
    const app = runtime(manager, cwd, 'tui')
    await app.start()
    const dialog = deferred<boolean>()
    app.confirm
      .mockImplementationOnce(() => dialog.promise)
      .mockResolvedValue(true)
    const left = app.call('add', ['left'])
    const right = app.call('add', ['right'])
    await vi.waitFor(() => expect(app.confirm).toHaveBeenCalledTimes(1))
    expect(saved(manager)).toHaveLength(1)
    dialog.resolve(true)
    await Promise.all([left, right])
    expect(saved(manager).at(-1)).toEqual({
      version: 1,
      tags: ['initial', 'left', 'right'],
    })
  })
  it('aborted approval never persists and does not poison the next queued call', async () => {
    const cwd = await workspace('abort')
    const manager = SessionManager.inMemory(cwd)
    const app = runtime(manager, cwd, 'tui')
    await app.start()
    const dialog = deferred<boolean>()
    app.confirm
      .mockImplementationOnce(() => dialog.promise)
      .mockResolvedValue(true)
    const controller = new AbortController()
    const call = app.call('add', ['cancelled'], controller.signal)
    const rejected = expect(call).rejects.toThrow('aborted')
    await vi.waitFor(() => expect(app.confirm).toHaveBeenCalled())
    expect(app.confirm.mock.calls[0][2]?.signal).toBe(controller.signal)
    controller.abort()
    dialog.resolve(true)
    await rejected
    await app.call('add', ['next'])
    expect(saved(manager).at(-1)).toEqual({ version: 1, tags: ['next'] })
  })
  it('does not write stale approved mutations into either session after a transition', async () => {
    const cwd = await workspace('stale')
    const old = SessionManager.inMemory(cwd)
    const next = SessionManager.inMemory(cwd)
    const app = runtime(old, cwd, 'tui')
    await app.start()
    const dialog = deferred<boolean>()
    app.confirm.mockImplementation(() => dialog.promise)
    const call = app.call('add', ['stale'])
    const rejected = expect(call).rejects.toThrow('Session changed')
    await vi.waitFor(() => expect(app.confirm).toHaveBeenCalled())
    await app.emit('session_shutdown')
    await app.switchTo(next)
    dialog.resolve(true)
    await rejected
    expect(saved(old)).toEqual([{ version: 1, tags: [] }])
    expect(saved(next)).toEqual([{ version: 1, tags: [] }])
  })
  it('rejects stale initialization and authorization reads after awaiting configuration', async () => {
    const cwd = await workspace('config-race', ['default'])
    const old = SessionManager.inMemory(cwd)
    const next = SessionManager.inMemory(cwd)
    const defaultsGate = deferred<void>()
    const readDefaults = config.readDefaultTags
    vi.spyOn(config, 'readDefaultTags').mockImplementationOnce(
      async (options) => {
        const tags = await readDefaults(options)
        await defaultsGate.promise
        return tags
      },
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = runtime(old, cwd)
    const starting = app.start()
    await app.emit('session_shutdown')
    await app.switchTo(next)
    defaultsGate.resolve()
    await starting
    expect(saved(old)).toEqual([])
    expect(saved(next)).toEqual([{ version: 1, tags: ['default'] }])
    await authorize()
    const permissionGate = deferred<void>()
    const readPermissions = config.readPersonalPermissions
    const spy = vi
      .spyOn(config, 'readPersonalPermissions')
      .mockImplementationOnce(async (options) => {
        const permission = await readPermissions(options)
        await permissionGate.promise
        return permission
      })
    const call = app.call('add', ['stale'])
    const rejected = expect(call).rejects.toThrow('Session changed')
    await vi.waitFor(() => expect(spy).toHaveBeenCalled())
    await app.emit('session_shutdown')
    await app.switchTo(old)
    permissionGate.resolve()
    await rejected
    expect(saved(old)).toEqual([{ version: 1, tags: ['default'] }])
    expect(saved(next)).toEqual([{ version: 1, tags: ['default'] }])
  })
  it('rejects external metadata changes made while approval was pending', async () => {
    const cwd = await workspace('external')
    const manager = SessionManager.inMemory(cwd)
    const app = runtime(manager, cwd, 'tui')
    await app.start()
    const dialog = deferred<boolean>()
    app.confirm.mockImplementation(() => dialog.promise)
    const call = app.call('add', ['stale'])
    const rejected = expect(call).rejects.toThrow('changed during approval')
    await vi.waitFor(() => expect(app.confirm).toHaveBeenCalled())
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['external'],
    })
    dialog.resolve(true)
    await rejected
    expect(saved(manager).at(-1)).toEqual({ version: 1, tags: ['external'] })
  })
})

describe('installed lifecycle contract with separate buses and worktree cwd', () => {
  it('initializes siblings/grandchildren before turns and isolates authorized additions and denied changes', async () => {
    await authorize()
    const parentCwd = await workspace('parent', ['project'])
    const childCwd = await workspace('worktree', ['worktree'])
    const parentManager = SessionManager.inMemory(parentCwd)
    const parent = runtime(parentManager, parentCwd)
    await parent.start()
    await parent.call('add', ['parent-added'])
    const leftManager = SessionManager.inMemory(childCwd)
    const rightManager = SessionManager.inMemory(childCwd)
    const left = runtime(leftManager, childCwd)
    const right = runtime(rightManager, childCwd)
    for (const child of [leftManager, rightManager]) {
      parent.bus.emit('subagents:child:session-created', {
        sessionId: child.getSessionId(),
        parentSessionId: parentManager.getSessionId(),
      })
    }
    await Promise.all([left.start(), right.start()])
    expect(saved(leftManager)[0]).toEqual({
      version: 1,
      tags: ['worktree', 'project', 'parent-added'],
    })
    await Promise.all([
      left.call('add', ['left']),
      right.call('add', ['right']),
    ])
    await expect(left.call('replace', ['denied'])).rejects.toThrow('no UI')
    const grandManager = SessionManager.inMemory(childCwd)
    left.bus.emit('subagents:child:session-created', {
      sessionId: grandManager.getSessionId(),
      parentSessionId: leftManager.getSessionId(),
    })
    const grand = runtime(grandManager, childCwd)
    await grand.start()
    expect(saved(grandManager)[0]).toEqual({
      version: 1,
      tags: ['worktree', 'project', 'parent-added', 'left'],
    })
    expect(saved(rightManager).at(-1)).toEqual({
      version: 1,
      tags: ['worktree', 'project', 'parent-added', 'right'],
    })
    expect(saved(parentManager).at(-1)).toEqual({
      version: 1,
      tags: ['project', 'parent-added'],
    })
  })
  it('inspection republishes external metadata without relying on a later child-created refresh', async () => {
    // Isolate the inspect path from the separately tested creation refresh. Keep the real
    // adapter/registry/lifecycle; only omit its optional transcript-reader boundary.
    const createAdapter = inheritance.createInheritanceAdapter
    vi.spyOn(inheritance, 'createInheritanceAdapter').mockImplementation(
      (options) => createAdapter({ ...options, refreshTags: undefined }),
    )
    const cwd = await workspace('inspect-publication')
    const manager = SessionManager.inMemory(cwd)
    const parent = runtime(manager, cwd)
    await parent.start()
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['inspected-external'],
    })
    expect((await parent.call('inspect')).structuredContent).toMatchObject({
      tags: ['inspected-external'],
    })
    const childCwd = await workspace('inspect-publication-child')
    const childManager = SessionManager.inMemory(childCwd)
    parent.bus.emit('subagents:child:session-created', {
      sessionId: childManager.getSessionId(),
      parentSessionId: manager.getSessionId(),
    })
    const child = runtime(childManager, childCwd)
    await child.start()
    expect(saved(childManager)).toEqual([
      { version: 1, tags: ['inspected-external'] },
    ])
  })
  it.each([true, false])(
    'inherits external authoritative parent snapshots before the first turn (inspect=%s)',
    async (inspect) => {
      const cwd = await workspace('external-parent')
      const childCwd = await workspace('external-child', ['child-local'])
      const manager = SessionManager.inMemory(cwd)
      const parent = runtime(manager, cwd)
      await parent.start()
      manager.appendCustomEntry('agent-toolkit.session-tags', {
        version: 1,
        tags: ['externally-updated'],
      })
      if (inspect) {
        expect((await parent.call('inspect')).structuredContent).toMatchObject({
          tags: ['externally-updated'],
        })
      }
      const childManager = SessionManager.inMemory(childCwd)
      // Emission returns only after the parent's transcript read and snapshot capture.
      parent.bus.emit('subagents:child:session-created', {
        sessionId: childManager.getSessionId(),
        parentSessionId: manager.getSessionId(),
      })
      manager.appendCustomEntry('agent-toolkit.session-tags', {
        version: 1,
        tags: ['later-parent'],
      })
      const child = runtime(childManager, childCwd)
      await child.start()
      expect(saved(childManager)).toEqual([
        { version: 1, tags: ['child-local', 'externally-updated'] },
      ])
    },
  )
  it.each([true, false])(
    'does not inherit stale parent tags after external invalid metadata (inspect=%s)',
    async (inspect) => {
      const cwd = await workspace('invalid-external-parent', ['older-parent'])
      const childCwd = await workspace('invalid-external-child', [
        'child-local',
      ])
      const manager = SessionManager.inMemory(cwd)
      const parent = runtime(manager, cwd)
      await parent.start()
      const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
      manager.appendCustomEntry('agent-toolkit.session-tags', {
        version: 99,
        tags: ['secret-canary'],
      })
      if (inspect) {
        await expect(parent.call('inspect')).rejects.toThrow('invalid')
      }
      const childManager = SessionManager.inMemory(childCwd)
      parent.bus.emit('subagents:child:session-created', {
        sessionId: childManager.getSessionId(),
        parentSessionId: manager.getSessionId(),
      })
      const child = runtime(childManager, childCwd)
      await child.start()
      expect(saved(childManager)).toEqual([
        { version: 1, tags: ['child-local'] },
      ])
      expect(stderr.mock.calls.flat().join(' ')).toContain(
        'parent session state is unavailable',
      )
      expect(stderr.mock.calls.flat().join(' ')).not.toContain('secret-canary')
      // Invalidating the publication must not remove the owner callback: later repairs are read.
      manager.appendCustomEntry('agent-toolkit.session-tags', {
        version: 1,
        tags: ['repaired-parent'],
      })
      const repairedManager = SessionManager.inMemory(childCwd)
      parent.bus.emit('subagents:child:session-created', {
        sessionId: repairedManager.getSessionId(),
        parentSessionId: manager.getSessionId(),
      })
      const repaired = runtime(repairedManager, childCwd)
      await repaired.start()
      expect(saved(repairedManager)).toEqual([
        { version: 1, tags: ['child-local', 'repaired-parent'] },
      ])
    },
  )
  it('publishes saved empty child state instead of inherited/default tags to its descendants', async () => {
    const cwd = await workspace('saved-child', ['default'])
    const parentManager = SessionManager.inMemory(cwd)
    const parent = runtime(parentManager, cwd)
    await parent.start()
    const childManager = SessionManager.inMemory(cwd)
    childManager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: [],
    })
    parent.bus.emit('subagents:child:session-created', {
      sessionId: childManager.getSessionId(),
      parentSessionId: parentManager.getSessionId(),
    })
    const child = runtime(childManager, cwd)
    await child.start()
    expect(saved(childManager)).toEqual([{ version: 1, tags: [] }])
    // No local defaults: the grandchild should inherit the child's saved [] rather than the parent.
    const grandCwd = await workspace('empty-grandchild')
    const grandManager = SessionManager.inMemory(grandCwd)
    child.bus.emit('subagents:child:session-created', {
      sessionId: grandManager.getSessionId(),
      parentSessionId: childManager.getSessionId(),
    })
    const grand = runtime(grandManager, grandCwd)
    await grand.start()
    expect(saved(grandManager)).toEqual([{ version: 1, tags: [] }])
    parent.bus.emit('subagents:child:disposed', {
      sessionId: childManager.getSessionId(),
    })
    // Saved metadata still survives disposal; the inheritance adapter does not delete transcript entries.
    expect(saved(childManager)).toEqual([{ version: 1, tags: [] }])
  })
  it('does not inherit stale tags or expose context errors when a parent context was invalidated before shutdown', async () => {
    const cwd = await workspace('invalidated-parent', ['stale-parent'])
    const manager = SessionManager.inMemory(cwd)
    const parent = runtime(manager, cwd, 'tui')
    await parent.start()
    parent.invalidateContext()
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const childCwd = await workspace('invalidated-child', ['child-local'])
    const childManager = SessionManager.inMemory(childCwd)
    expect(() =>
      parent.bus.emit('subagents:child:session-created', {
        sessionId: childManager.getSessionId(),
        parentSessionId: manager.getSessionId(),
      })
    ).not.toThrow()
    const child = runtime(childManager, childCwd)
    await child.start()
    expect(saved(childManager)).toEqual([{ version: 1, tags: ['child-local'] }])
    expect(stderr.mock.calls.flat().join(' ')).toContain(
      'parent session state is unavailable',
    )
    expect(stderr.mock.calls.flat().join(' ')).not.toContain('secret-canary')
    // Teardown uses stored plain identity, not accessors on the invalidated context.
    await expect(parent.emit('session_shutdown')).resolves.toBeUndefined()
  })
  it('warns about missing initialization but not a filtered tool', async () => {
    const cwd = await workspace('diagnostics')
    const manager = SessionManager.inMemory(cwd)
    const parent = runtime(manager, cwd, 'tui')
    await parent.start()
    parent.bus.emit('subagents:child:session-created', {
      sessionId: 'missing',
      parentSessionId: manager.getSessionId(),
    })
    parent.bus.emit('subagents:child:bound', { sessionId: 'missing' })
    expect(parent.notify.mock.calls[0]).toEqual([
      expect.stringContaining('not initialized'),
      'warning',
    ])
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const headlessManager = SessionManager.inMemory(cwd)
    const headless = runtime(headlessManager, cwd)
    await headless.start()
    const childManager = SessionManager.inMemory(cwd)
    headless.bus.emit('subagents:child:session-created', {
      sessionId: childManager.getSessionId(),
      parentSessionId: headlessManager.getSessionId(),
    })
    const child = runtime(childManager, cwd)
    await child.start()
    child.setTools(['read'])
    headless.bus.emit('subagents:child:bound', {
      sessionId: childManager.getSessionId(),
    })
    expect(stderr).not.toHaveBeenCalled()
  })
})

describe('Squire process handoff', () => {
  it('snapshots authoritative parent tags for a fresh child without exposing tags in launch fields', async () => {
    const parent = SessionManager.inMemory()
    const parentRuntime = runtime(parent, await workspace('squire-parent', ['initial']))
    await parentRuntime.start()
    parent.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['latest-secret-tag'],
    })
    const child = SessionManager.inMemory()
    const parentId = parent.getSessionId()
    const childId = child.getSessionId()
    const event = {
      parent: parentId,
      args: ['pi', '--session-id', childId],
      env: { PI_DELEGATE_PARENT: parentId } as Record<string, string>,
    }
    parentRuntime.bus.emit('session:launch', event)
    expect(JSON.stringify(event)).not.toContain('latest-secret-tag')
    expect(event.env.AGENT_TOOLKIT_TAG_HANDOFF).toMatch(/^[a-f0-9]{64}$/)
    parent.appendCustomEntry('agent-toolkit.session-tags', { version: 1, tags: ['later'] })
    vi.stubEnv('PI_DELEGATE_PARENT', parentId)
    vi.stubEnv('AGENT_TOOLKIT_TAG_HANDOFF', event.env.AGENT_TOOLKIT_TAG_HANDOFF)
    const childRuntime = runtime(child, await workspace('squire-child', ['local']))
    await childRuntime.start()
    expectResult(await childRuntime.call('inspect'), {
      sessionId: childId,
      tags: ['local', 'latest-secret-tag'],
      changed: false,
    })
    expect(
      await import('node:fs/promises').then((fs) =>
        fs.readdir(join(root, 'personal/session-tags-handoffs'))
      ),
    ).toEqual([])
  })

  it('does not hand off for resumes, forks, or a different direct parent', async () => {
    const parent = SessionManager.inMemory()
    const instance = runtime(parent, await workspace('squire-skips', ['tag']))
    await instance.start()
    for (
      const event of [
        { parent: parent.getSessionId(), args: ['pi', '--session', 'file'] },
        { parent: parent.getSessionId(), args: ['pi', '--fork', 'file', '--session-id', 'child'] },
        { parent: 'another-parent', args: ['pi', '--session-id', 'child'] },
      ]
    ) {
      const payload = { ...event, env: { PI_DELEGATE_PARENT: parent.getSessionId() } }
      instance.bus.emit('session:launch', payload)
      expect(payload.env).toEqual({ PI_DELEGATE_PARENT: parent.getSessionId() })
    }
  })

  it('rejects a handoff when the child environment names another parent', async () => {
    const parent = SessionManager.inMemory()
    const child = SessionManager.inMemory()
    const instance = runtime(parent, await workspace('squire-mismatch-parent', ['secret']))
    await instance.start()
    const event = {
      parent: parent.getSessionId(),
      args: ['pi', '--session-id', child.getSessionId()],
      env: { PI_DELEGATE_PARENT: parent.getSessionId() } as Record<string, string>,
    }
    instance.bus.emit('session:launch', event)
    vi.stubEnv('PI_DELEGATE_PARENT', 'wrong')
    vi.stubEnv('AGENT_TOOLKIT_TAG_HANDOFF', event.env.AGENT_TOOLKIT_TAG_HANDOFF)
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const target = runtime(child, await workspace('squire-mismatch-child', ['local']))
    await target.start()
    expectResult(await target.call('inspect'), {
      sessionId: child.getSessionId(),
      tags: ['local'],
      changed: false,
    })
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('could not be read'))
    expect(JSON.stringify(stderr.mock.calls)).not.toContain('secret')
  })
})
