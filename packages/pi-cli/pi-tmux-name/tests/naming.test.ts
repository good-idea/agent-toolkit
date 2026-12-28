import type { ExtensionAPI, ExtensionContext, InputEvent } from '@earendil-works/pi-coding-agent'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import tmuxName from '../extensions/index.js'

const execFile = vi.hoisted(() =>
  vi.fn<(file: string, args: string[]) => Promise<{ stdout: string }>>()
)
vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util')
  return { execFile: Object.assign(() => {}, { [promisify.custom]: execFile }) }
})

type Handler = (event: InputEvent, ctx: ExtensionContext) => unknown
type Registry = ExtensionContext['modelRegistry']
type Completion = Awaited<ReturnType<ReturnType<Registry['streamSimple']>['result']>>

function fixture(mode: ExtensionContext['mode'] = 'tui', name = 'pi') {
  let current = { pane: '%8', window: '@12', automaticRename: '1', name }
  execFile.mockImplementation(async (_file, [command]) => {
    if (command === 'display-message') {
      const { pane, window, automaticRename, name } = current
      return { stdout: `${pane}\t${window}\t${automaticRename}\t${name}\n` }
    }
    return { stdout: '' }
  })

  const handlers = new Map<string, Handler>()
  let update: NonNullable<Parameters<ExtensionAPI['registerCommand']>[1]>['handler']
  const api = {
    registerCommand: (name: string, options: Parameters<ExtensionAPI['registerCommand']>[1]) => {
      if (name === 'update-tmux-name') update = options.handler
    },
    on: (event: string, handler: Handler) => handlers.set(event, handler),
  }
  tmuxName(api as unknown as ExtensionAPI)

  const completions: ((response: Completion) => void)[] = []
  const streamSimple = vi.fn<Registry['streamSimple']>(() => {
    const response = new Promise<Completion>((resolve) => completions.push(resolve))
    return { result: () => response } as ReturnType<Registry['streamSimple']>
  })
  const model = { provider: 'cheap', id: 'org/nano' }
  const find = vi.fn((provider, id) =>
    provider === model.provider && id === model.id ? model : undefined
  )
  const registry = { find, hasConfiguredAuth: vi.fn(() => true), streamSimple }
  let sessionId = 'first'
  const branch: unknown[] = []
  const notify = vi.fn()
  const ctx = {
    ui: { notify },
    mode,
    sessionManager: { getSessionId: () => sessionId, getBranch: () => branch },
    modelRegistry: registry,
  } as unknown as ExtensionContext

  vi.stubEnv('TMUX', '/tmp/tmux,123,0')
  vi.stubEnv('TMUX_PANE', '%8')
  vi.stubEnv('PI_TMUX_NAME_MODEL', 'cheap/org/nano')
  const emit = (event: string, input?: Partial<InputEvent>) =>
    handlers.get(event)!(input as InputEvent, ctx)
  return {
    streamSimple,
    registry,
    branch,
    update: () => update('', ctx as Parameters<typeof update>[1]),
    setWindow: (changes: Partial<typeof current>) => {
      current = { ...current, ...changes }
    },
    switchSession: () => {
      sessionId = 'next'
      emit('session_start')
    },
    start: () => emit('session_start'),
    input: (text: string, source: InputEvent['source'] = 'interactive') =>
      emit('input', { text, source }),
    shutdown: () => emit('session_shutdown'),
    reply: (text: string, stopReason: Completion['stopReason'] = 'stop') => {
      completions.shift()!({ content: [{ type: 'text', text }], stopReason } as Completion)
    },
  }
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve))
const renames = () =>
  execFile.mock.calls.filter(([, [command]]) => command === 'if-shell').map((
    [file, args],
  ) => [file, args])

let agentDir: string
beforeEach(() => {
  agentDir = mkdtempSync(join(tmpdir(), 'pi-tmux-name-'))
  vi.stubEnv('PI_CODING_AGENT_DIR', agentDir)
})

afterEach(() => {
  rmSync(agentDir, { recursive: true, force: true })
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe('Pi window naming', () => {
  it('waits for input after an unclear reply, targets the original pane, and stops after rename', async () => {
    const pi = fixture()
    pi.start()
    expect(pi.input('Can you help?')).toBeUndefined()
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(1)
    expect(pi.registry.find).toHaveBeenCalledExactlyOnceWith('cheap', 'org/nano')
    pi.reply('unclear')
    await flush()
    expect(renames()).toEqual([])
    expect(pi.streamSimple).toHaveBeenCalledTimes(1)

    pi.input('Reset the database, then run the scripts.')
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(2)
    expect(pi.streamSimple.mock.calls[1][1]).toMatchObject({
      messages: [{
        role: 'user',
        content: '["Can you help?","Reset the database, then run the scripts."]',
      }],
    })
    pi.reply('reset-db\n')
    await flush()
    expect(renames()).toEqual([[
      'tmux',
      [
        'if-shell',
        '-F',
        '-t',
        '%8',
        '#{&&:#{==:#{pane_id},%8},#{&&:#{==:#{window_id},@12},#{&&:#{==:#{window_name},#{l:pi}},#{==:#{automatic-rename},1}}}}',
        'rename-window -t @12 reset-db',
      ],
    ]])

    const calls = execFile.mock.calls.length
    pi.input('Now restart the application.')
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(2)
    expect(execFile).toHaveBeenCalledTimes(calls)

    pi.shutdown()
    pi.setWindow({ name: 'reset-db' })
    pi.start()
    pi.input('Another prompt after reload')
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(2)
  })

  it('uses the naming model from global settings without an environment opt-in', async () => {
    const pi = fixture()
    vi.stubEnv('PI_TMUX_NAME_MODEL', undefined)
    writeFileSync(join(agentDir, 'settings.json'), '{"tmuxName":{"model":"cheap/org/nano"}}')
    pi.start()
    pi.input('Reset the database')
    await flush()
    expect(pi.registry.find).toHaveBeenCalledExactlyOnceWith('cheap', 'org/nano')
    expect(pi.streamSimple).toHaveBeenCalledTimes(1)
    pi.reply('reset-db')
    await flush()
    expect(renames()).toHaveLength(1)
  })

  it('prefers the environment selection to global settings', async () => {
    const pi = fixture()
    writeFileSync(join(agentDir, 'settings.json'), '{"tmuxName":{"model":"other/provider-model"}}')
    pi.start()
    pi.input('Reset the database')
    await flush()
    expect(pi.registry.find).toHaveBeenCalledExactlyOnceWith('cheap', 'org/nano')
    pi.shutdown()
  })

  it.each(['{', '{"tmuxName":{"model":12}}'])(
    'ignores invalid global settings: %s',
    async (raw) => {
      const pi = fixture()
      vi.stubEnv('PI_TMUX_NAME_MODEL', undefined)
      writeFileSync(join(agentDir, 'settings.json'), raw)
      pi.start()
      pi.input('Reset the database')
      await flush()
      expect(execFile).not.toHaveBeenCalled()
      expect(pi.streamSimple).not.toHaveBeenCalled()
    },
  )

  it('explicitly renames a custom window using only recent user text from this branch', async () => {
    const pi = fixture('tui', 'old#{window_name},name')
    pi.branch.push(
      { type: 'message', message: { role: 'user', content: 'Older than the last three' } },
      { type: 'message', message: { role: 'user', content: 'Fix the export' } },
      { type: 'message', message: { role: 'assistant', content: 'Assistant text stays local' } },
      {
        type: 'message',
        message: {
          role: 'user',
          content: [
            { type: 'text', text: 'Use UTF-8' },
            { type: 'image', data: 'image stays local', mimeType: 'image/png' },
          ],
        },
      },
      { type: 'message', message: { role: 'user', content: 'Add a fixture' } },
    )
    pi.start()
    const updating = pi.update()
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(1)
    expect(pi.streamSimple.mock.calls[0][1].messages).toMatchObject([
      { role: 'user', content: '["Fix the export","Use UTF-8","Add a fixture"]' },
    ])
    pi.reply('fix-export')
    await updating
    expect(renames()).toEqual([[
      'tmux',
      [
        'if-shell',
        '-F',
        '-t',
        '%8',
        '#{&&:#{==:#{pane_id},%8},#{&&:#{==:#{window_id},@12},#{&&:#{==:#{window_name},#{l:old##{window_name#}#,name}},#{==:#{automatic-rename},1}}}}',
        'rename-window -t @12 fix-export',
      ],
    ]])
  })

  it('does not request an update if there is no user text', async () => {
    const pi = fixture('tui', 'already-named')
    pi.branch.push({ type: 'message', message: { role: 'assistant', content: 'Not user text' } })
    await pi.update()
    expect(pi.streamSimple).not.toHaveBeenCalled()
    expect(renames()).toEqual([])
  })

  it('discards an explicit rename that resolves after the session changes', async () => {
    const pi = fixture('tui', 'already-named')
    pi.branch.push({ type: 'message', message: { role: 'user', content: 'Fix the export' } })
    const updating = pi.update()
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(1)
    pi.switchSession()
    pi.reply('fix-export')
    await updating
    expect(renames()).toEqual([])
  })

  it('coalesces overlapping inputs without losing the recent clarification', async () => {
    const pi = fixture()
    pi.start()
    pi.input('Help?')
    await flush()
    pi.input('Actually, use staging.')
    pi.input('Reset the staging database.')
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(1)
    pi.reply('unclear')
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(2)
    expect(pi.streamSimple.mock.calls[1][1].messages).toMatchObject([
      { role: 'user', content: '["Help?","Actually, use staging.","Reset the staging database."]' },
    ])
    pi.reply('reset-staging-db')
    await flush()
    expect(renames()).toHaveLength(1)
  })

  it('bounds the input and omits commands, injected messages, and unsupported sources', async () => {
    const pi = fixture()
    pi.start()
    pi.input('  ')
    pi.input('/skill:example private text')
    pi.input('!echo secret')
    pi.input('Extension content', 'extension')
    pi.input('RPC content', 'rpc')
    await flush()
    expect(pi.streamSimple).not.toHaveBeenCalled()

    const boundedText = 'x'.repeat(512)
    pi.input(`${boundedText}prompt tail not sent`)
    await flush()
    for (const text of ['one', 'two', 'three', 'four']) pi.input(text)
    pi.reply('unclear')
    await flush()
    expect(pi.streamSimple.mock.calls[0][1].messages).toMatchObject([
      { role: 'user', content: JSON.stringify([boundedText]) },
    ])
    expect(pi.streamSimple.mock.calls[1][1].messages).toMatchObject([
      { role: 'user', content: '["two","three","four"]' },
    ])
    pi.shutdown()
    pi.reply('reset-db')
  })

  it.each(
    [
      ['custom window', 'tui', 'my-work'],
      ['RPC mode', 'rpc', 'pi'],
      ['print/subagent mode', 'print', 'pi'],
      ['JSON/subagent mode', 'json', 'pi'],
    ] as const,
  )('does not request a model for %s', async (_case, mode, name) => {
    const pi = fixture(mode, name)
    pi.start()
    pi.input('Reset the database')
    await flush()
    expect(pi.registry.find).not.toHaveBeenCalled()
    expect(pi.streamSimple).not.toHaveBeenCalled()
    if (mode !== 'tui') expect(execFile).not.toHaveBeenCalled()
  })

  it.each([
    ['missing pane', 'TMUX_PANE', undefined],
    ['outside tmux', 'TMUX', undefined],
    ['not opted in', 'PI_TMUX_NAME_MODEL', undefined],
    ['malformed model selection', 'PI_TMUX_NAME_MODEL', 'nano'],
  ])('does not run tmux when %s', async (_case, variable, value) => {
    const pi = fixture()
    vi.stubEnv(variable!, value)
    pi.start()
    pi.input('Reset the database')
    await flush()
    expect(execFile).not.toHaveBeenCalled()
    expect(pi.streamSimple).not.toHaveBeenCalled()
  })

  it.each(['unknown model', 'missing auth', 'missing tmux'])(
    'fails quietly on %s without fallback',
    async (failure) => {
      const pi = fixture()
      if (failure === 'unknown model') vi.stubEnv('PI_TMUX_NAME_MODEL', 'cheap/no-such-model')
      if (failure === 'missing auth') pi.registry.hasConfiguredAuth.mockReturnValue(false)
      if (failure === 'missing tmux') execFile.mockRejectedValue(new Error('ENOENT'))
      pi.start()
      pi.input('Reset database')
      await flush()
      expect(pi.streamSimple).not.toHaveBeenCalled()
      const count = execFile.mock.calls.length
      pi.input('Reset database anyway')
      await flush()
      expect(execFile).toHaveBeenCalledTimes(count)
    },
  )

  it.each(
    [
      ['renamed to a custom name', { name: 'leave-this-alone' }],
      ['renamed to another generic name', { name: 'node', automaticRename: '0' }],
      ['pane moved to a different window', { window: '@45' }],
    ] as const,
  )('stops before inference when the original window was %s', async (_case, change) => {
    const pi = fixture()
    pi.start()
    await flush()
    pi.setWindow(change)
    pi.input('Reset the database')
    await flush()
    expect(pi.registry.find).not.toHaveBeenCalled()
    expect(renames()).toEqual([])
    const count = execFile.mock.calls.length
    pi.input('Try again')
    await flush()
    expect(execFile).toHaveBeenCalledTimes(count)
  })

  it.each([
    ['shell injection', 'reset-db; kill-server'],
    ['capitalized', 'Reset-Db'],
    ['too long', 'abcdefghijklmnopqrstuvwxy'],
    ['too many words', 'a-b-c-d'],
    ['generic', 'pi'],
    ['extra lines', 'reset-db\nand then this'],
  ])('never sends %s to tmux', async (_case, label) => {
    const pi = fixture()
    pi.start()
    pi.input('Reset the database')
    await flush()
    pi.reply(label)
    await flush()
    expect(renames()).toEqual([])
  })

  it('ends after three failed attempts and ignores all later input', async () => {
    const pi = fixture()
    pi.start()
    for (
      const [text, stop] of [['unclear', 'stop'], ['reset-db', 'length'], [
        'reset-db',
        'error',
      ]] as const
    ) {
      pi.input('Reset the database')
      await flush()
      pi.reply(text, stop)
      await flush()
    }

    const calls = execFile.mock.calls.length
    pi.input('Reset the database now')
    await flush()
    expect(pi.streamSimple).toHaveBeenCalledTimes(3)
    expect(execFile).toHaveBeenCalledTimes(calls)
    expect(renames()).toEqual([])
  })

  it('ignores a usable label returned after the inference deadline', async () => {
    const deadline = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal)
    const pi = fixture()
    pi.start()
    pi.input('Reset the database')
    await flush()
    deadline.abort()
    expect(pi.streamSimple.mock.calls[0][2]?.signal?.aborted).toBe(true)
    pi.reply('reset-db')
    await flush()
    expect(renames()).toEqual([])
    expect(pi.streamSimple).toHaveBeenCalledTimes(1)
  })

  it.each(['shutdown', 'session switch'])(
    'cancels and discards a late result after %s',
    async (ending) => {
      const pi = fixture()
      pi.start()
      pi.input('Reset the database')
      await flush()
      const request = pi.streamSimple.mock.calls[0][2]
      if (ending === 'shutdown') pi.shutdown()
      else pi.switchSession()
      expect(request?.signal?.aborted).toBe(true)
      pi.reply('reset-db')
      await flush()
      expect(renames()).toEqual([])
    },
  )
})
