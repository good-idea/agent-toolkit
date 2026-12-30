import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import { visibleWidth } from '@earendil-works/pi-tui'
import { runProgram } from '@good-idea/session-tracker'
import { mkdtemp, readdir, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import registerTrackerCommand from '../extensions/command.js'

const directories: string[] = []
const previousAgentDir = process.env.PI_CODING_AGENT_DIR

afterEach(async () => {
  if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR
  else process.env.PI_CODING_AGENT_DIR = previousAgentDir
  await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

/* Register the real command against the small UI surface it actually uses. */
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'tracker-command-'))
  directories.push(dir)
  process.env.PI_CODING_AGENT_DIR = dir
  let sessionId = 'session_01'
  const output: { text: string; level?: string }[] = []
  let select: (title: string, options: string[]) => Promise<string | undefined> = async () =>
    'Cancel'
  const ctx = {
    cwd: '/work',
    hasUI: true,
    mode: 'tui',
    sessionManager: { getSessionId: () => sessionId },
    ui: {
      theme: {
        fg: (_color: string, text: string) => text,
        bold: (text: string) => text,
        italic: (text: string) => text,
        underline: (text: string) => text,
      },
      notify: (text: string, level?: string) => output.push({ text, level }),
      select: (title: string, options: string[]) => select(title, options),
      setStatus: () => {},
      custom: async (
        factory: (
          tui: object,
          theme: unknown,
          keys: object,
          done: () => void,
        ) => { render: (width: number) => string[] },
      ) => {
        const component = factory(
          { terminal: { rows: 24 }, requestRender() {} },
          ctx.ui.theme,
          {},
          () => {},
        )
        output.push({
          text: component.render(Math.max(5, (process.stdout.columns ?? 80) - 2)).join('\n'),
          level: 'info',
        })
      },
    },
  } as unknown as ExtensionCommandContext
  let handler: (args: string, ctx: ExtensionCommandContext) => Promise<void> = async () => {
    throw new Error('command not registered')
  }
  const pi = {
    registerCommand(name: string, options: { handler: typeof handler }) {
      if (name === 'tracker') handler = options.handler
    },
  } as unknown as ExtensionAPI
  registerTrackerCommand(pi, () => {})
  const env = { PI_CODING_AGENT_DIR: dir, PI_SESSION_ID: sessionId }
  return {
    ctx,
    dir,
    env,
    output,
    run: async (args: string) => {
      output.length = 0
      await handler(args, ctx)
    },
    setSelect: (next: typeof select) => {
      select = next
    },
    setSession: (next: string) => {
      sessionId = next
    },
  }
}

it('shares CLI state and preserves quoted JSON and escaped quotes', async () => {
  const f = await fixture()
  expect((await runProgram(['init'], f.env)).exitCode).toBe(0)
  await f.run(
    `thread-create '{"parent":null,"id":"01","title":"Say \\"hello\\" here","status":"active"}' --reason 'start work'`,
  )
  expect(f.output.some(item => item.level === 'error')).toBe(false)
  const show = await runProgram(['show'], f.env)
  expect(JSON.parse(show.stdout).threads[0].title).toBe('Say "hello" here')
  await f.run('')
  expect(f.output.map(item => item.text).join('\n')).toContain('Say "hello" here')
  await f.run('show')
  expect(JSON.parse(f.output[0]!.text).threads[0].id).toBe('01')
})

it('renders filtered TUI status and keeps full detail independent of the view', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await runProgram([
    'thread-create',
    '{"parent":null,"id":"t","title":"Main thread","status":"active"}',
  ], f.env)
  await runProgram([
    'work-item-create',
    '{"id":"p1","thread":"t","title":"Ready workItem","status":"ready","source":"distinct-source"}',
  ], f.env)
  await runProgram(
    ['thread-create', '{"parent":null,"id":"deferred","title":"Deferred","status":"parked"}'],
    f.env,
  )
  await runProgram([
    'work-item-create',
    '{"id":"p2","thread":"deferred","title":"Other workItem","status":"ready"}',
  ], f.env)

  await f.run('status --view actionable')
  expect(f.output[0]?.text).toContain('● p1')
  expect(f.output[0]?.text).toContain('Ready workItem')
  expect(f.output[0]?.text).not.toContain('Other workItem')
  expect(f.output[0]?.text).not.toContain('distinct-source')

  await f.run('status --view actionable --full')
  expect(f.output[0]?.text).toContain('● p1')
  expect(f.output[0]?.text).toContain('Ready workItem')
  expect(f.output[0]?.text).not.toContain('Other workItem')
  expect(f.output[0]?.text).toContain('distinct-source')

  await f.run('status --view full')
  expect(f.output[0]?.text).toContain('Other workItem')
  expect(f.output[0]?.text).not.toContain('distinct-source')
})

it('fits the TUI notification width even on a narrow terminal', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  const descriptor = Object.getOwnPropertyDescriptor(process.stdout, 'columns')
  try {
    Object.defineProperty(process.stdout, 'columns', { configurable: true, value: 22 })
    await f.run('status')
    expect(f.output[0]?.level).toBe('info')
    expect(f.output[0]!.text.split('\n').every(line => visibleWidth(line) <= 20)).toBe(true)
  } finally {
    if (descriptor) Object.defineProperty(process.stdout, 'columns', descriptor)
    else Reflect.deleteProperty(process.stdout, 'columns')
  }
})

it('reports a missing tracker without initializing it', async () => {
  const f = await fixture()
  await f.run('')
  expect(f.output.some(item => item.level === 'error')).toBe(true)
  expect((await runProgram(['show'], f.env)).exitCode).toBe(1)
})

it('shows the field guide without reading or initializing an idle tracker, including RPC', async () => {
  const f = await fixture()
  await f.run('guide')
  expect(f.output[0]?.level).toBe('info')
  expect(f.output[0]?.text).toContain('Threads and WorkItems')
  expect(f.output[0]?.text).toContain('the Thread field shows its')
  const guide = f.output[0]?.text
  await f.run('?')
  expect(f.output[0]?.text).toBe(guide)
  expect(await readdir(f.dir)).toEqual([])
  f.ctx.mode = 'rpc'
  await f.run('guide')
  expect(f.output[0]?.text).toContain('/tracker guidance')
  expect(f.output[0]?.text).toContain('Park a thread to defer its WorkItems')
  expect(f.output[0]?.text).toContain('/tracker open <work-item-id>')
  expect(f.output[0]?.text).not.toContain('\x1b[')
  await f.run('?')
  expect(f.output[0]?.text).toContain('Threads and WorkItems')
  expect(await readdir(f.dir)).toEqual([])
})

it('rejects extra guide arguments without initializing a tracker or changing the CLI', async () => {
  const f = await fixture()
  for (const args of ['guide extra', 'guide --help', '? extra', '? --help']) {
    await f.run(args)
    expect(f.output[0]?.level).toBe('error')
  }
  expect((await runProgram(['guide'], f.env)).exitCode).not.toBe(0)
  expect((await runProgram(['?'], f.env)).exitCode).not.toBe(0)
  expect(await readdir(f.dir)).toEqual([])
})

it('keeps JSON and RPC status raw while slash full does not alter CLI output', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await f.run('status --json --full')
  expect(JSON.parse(f.output[0]!.text).view).toBe('full')
  f.ctx.mode = 'rpc'
  await f.run('status --full')
  const cli = await runProgram(['status'], f.env)
  expect(f.output[0]?.text).toBe(cli.stdout.trimEnd())
  expect((await runProgram(['status', '--full'], f.env)).exitCode).not.toBe(0)
})

it('documents slash-only full and never consumes it from unrelated commands', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await f.run('status --help')
  expect(f.output[0]?.text).toContain('/tracker guidance')
  expect(f.output[0]?.text).toContain('/tracker status --full')
  expect(f.output[0]?.text).toContain('/tracker guide')
  expect(f.output[0]?.text).toContain('/tracker ?')
  await f.run('init --full')
  expect(f.output.some(item => item.level === 'error')).toBe(true)
  await f.run('status --view --full')
  expect(f.output.some(item => item.level === 'error')).toBe(true)
  await f.run('status --full --full')
  expect(f.output.some(item => item.level === 'error')).toBe(true)
})

it('rejects malformed quoting without changing tracker state', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await f.run(`thread-create '{"id":"01"}`)
  expect(f.output[0]?.level).toBe('error')
  const show = await runProgram(['show'], f.env)
  expect(JSON.parse(show.stdout).threads).toEqual([])
})

it('confirms exact clear with the session and path before deleting', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  let prompt = ''
  let options: string[] = []
  f.setSelect(async (title, choices) => {
    prompt = title
    options = choices
    return 'Delete tracker'
  })
  await f.run('clear')
  expect(options).toEqual(['Cancel', 'Delete tracker'])
  expect(prompt).toContain('session_01')
  expect(prompt).toContain(join(f.dir, 'session-tracker', 'session_01'))
  expect(prompt).toContain('irreversibly')
  expect((await runProgram(['show'], f.env)).exitCode).toBe(1)
})

it('does not delete on denial, absent UI, or non-exact clear forms', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await f.run('clear')
  f.setSelect(async () => 'Delete tracker')
  f.ctx.hasUI = false
  await f.run('clear')
  f.ctx.hasUI = true
  for (const args of ['clear --confirm session_01', '--json clear', 'clear extra', "'clear'"]) {
    await f.run(args)
  }
  expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
})

it('preserves the tracker when selection is cancelled, escaped, or unexpected', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  for (const choice of ['Cancel', undefined, 'unexpected']) {
    f.setSelect(async () => choice)
    await f.run('clear')
    expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
  }
})

it('accepts clear as an ID or reason and shows clear help without prompting', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  f.setSelect(async () => {
    throw new Error('unexpected confirmation')
  })
  await f.run(
    `thread-create '{"parent":null,"id":"clear","title":"Work","status":"active"}' --reason clear`,
  )
  expect(f.output.some(item => item.level === 'error')).toBe(false)
  await f.run('focus clear')
  expect(f.output.some(item => item.level === 'error')).toBe(false)
  const show = await runProgram(['show'], f.env)
  expect(JSON.parse(show.stdout).focus).toBe('clear')
  await f.run('clear --help')
  expect(f.output.map(item => item.text).join('\n')).toContain('clear')
  expect(f.output.some(item => item.level === 'error')).toBe(false)
})

it('does not ask to clear an absent tracker', async () => {
  const f = await fixture()
  let prompted = false
  f.setSelect(async () => {
    prompted = true
    return 'Delete tracker'
  })
  await f.run('clear')
  expect(prompted).toBe(false)
  expect(f.output.some(item => item.level === 'error')).toBe(true)
})

it('preserves a tracker replaced at the same path during confirmation', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  const path = join(f.dir, 'session-tracker', 'session_01')
  f.setSelect(async () => {
    await rename(path, `${path}-old`)
    expect((await runProgram(['init'], f.env)).exitCode).toBe(0)
    expect(
      (await runProgram(
        ['thread-create', '{"parent":null,"id":"new","title":"Replacement","status":"active"}'],
        f.env,
      )).exitCode,
    ).toBe(0)
    return 'Delete tracker'
  })
  await f.run('clear')
  expect(f.output.some(item => item.level === 'error')).toBe(true)
  const show = await runProgram(['show'], f.env)
  expect(JSON.parse(show.stdout).threads[0].title).toBe('Replacement')
})

it('does not delete when session or directory changes during confirmation', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  f.setSelect(async () => {
    f.setSession('session_02')
    return 'Delete tracker'
  })
  await f.run('clear')
  expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
  f.setSession('session_01')
  f.setSelect(async () => {
    f.ctx.cwd = '/other'
    return 'Delete tracker'
  })
  await f.run('clear')
  expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
  const other = await mkdtemp(join(tmpdir(), 'tracker-command-other-'))
  directories.push(other)
  f.setSelect(async () => {
    process.env.PI_CODING_AGENT_DIR = other
    return 'Delete tracker'
  })
  await f.run('clear')
  expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
})

it('default modal hides done records and shows unfinished blockers; full restores them', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await runProgram(
    ['thread-create', '{"parent":null,"id":"t","title":"Main","status":"active"}'],
    f.env,
  )
  await runProgram([
    'work-item-create',
    '{"id":"a","thread":"t","title":"First work","status":"active"}',
  ], f.env)
  await runProgram([
    'work-item-create',
    '{"id":"d","thread":"t","title":"Finished work","status":"done"}',
  ], f.env)
  await runProgram([
    'work-item-create',
    '{"id":"b","thread":"t","title":"Blocked work","status":"blocked","dependsOn":["a","d"]}',
  ], f.env)
  const descriptor = Object.getOwnPropertyDescriptor(process.stdout, 'rows')
  Object.defineProperty(process.stdout, 'rows', { configurable: true, value: 100 })
  try {
    await f.run('')
    const compact = f.output[0]!.text
    expect(compact).toContain('blocked (a)')
    expect(compact).not.toContain('Finished work')
    expect(compact).toContain('1/3 done')
    await f.run('full')
    expect(f.output[0]!.text).toContain('Finished work')
  } finally {
    if (descriptor) Object.defineProperty(process.stdout, 'rows', descriptor)
    else Reflect.deleteProperty(process.stdout, 'rows')
  }
})

it('opens a recorded worker only through the unambiguous Squire command and never changes state', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await runProgram(
    ['thread-create', '{"parent":null,"id":"t","title":"Main","status":"active"}'],
    f.env,
  )
  await runProgram([
    'work-item-create',
    '{"id":"p","thread":"t","title":"Work","status":"active","worker":{"delegationId":"safe-01","sessionId":"00000000-0000-4000-8000-000000000001"}}',
  ], f.env)
  // The fixture supplies a real command handler; substitute only the host API boundaries.
  const before = (await runProgram(['show'], f.env)).stdout
  const messages: unknown[] = []
  let command = [{
    name: 'delegate-open',
    source: 'extension',
    sourceInfo: { path: '/x/pi-squire/src/index.ts' },
  }]
  let idle = true
  let handler: (args: string, ctx: ExtensionCommandContext) => Promise<void> = async () => {}
  const pi = {
    registerCommand(_name: string, options: { handler: typeof handler }) {
      handler = options.handler
    },
    getCommands: () => command,
    sendUserMessage: (...args: unknown[]) => messages.push(args),
  } as unknown as ExtensionAPI
  registerTrackerCommand(pi, () => {})
  f.ctx.isIdle = () => idle
  await handler('open p worker', f.ctx)
  expect(messages).toEqual([['/delegate-open safe-01 --switch', { expandPromptTemplates: true }]])
  command = [{
    name: 'delegate-open',
    source: 'prompt',
    sourceInfo: { path: '/x/pi-squire/src/index.ts' },
  }]
  await handler('open p worker', f.ctx)
  command = [{
    name: 'delegate-open',
    source: 'extension',
    sourceInfo: { path: '/other/index.ts' },
  }]
  await handler('open p worker', f.ctx)
  idle = false
  await handler('open p worker', f.ctx)
  f.ctx.mode = 'rpc'
  await handler('open p worker', f.ctx)
  expect(messages).toHaveLength(1)
  expect(f.output.filter(item => item.level === 'error')).toHaveLength(4)
  expect((await runProgram(['show'], f.env)).stdout).toBe(before)
})

it('offers the worker/review picker and dispatches only the user-selected worker', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await runProgram(
    ['thread-create', '{"parent":null,"id":"t","title":"Main","status":"active"}'],
    f.env,
  )
  await runProgram([
    'work-item-create',
    '{"id":"p","thread":"t","title":"Work","status":"active","worker":{"delegationId":"worker1","sessionId":"00000000-0000-4000-8000-000000000001"}}',
  ], f.env)
  const base = 'a'.repeat(40), tip = 'b'.repeat(40)
  const result = await runProgram([
    'review-set',
    'p',
    JSON.stringify({
      state: 'open',
      worktree: '/work',
      branch: 'main',
      revision: `${base}..${tip}`,
      window: 'review',
      checks: 'ok',
      next: 'review',
      lumiere: { target: `commit:${tip}`, windowId: '@4', paneId: '%9' },
    }),
  ], f.env)
  expect(result.exitCode).toBe(0)
  const messages: unknown[] = []
  let handler: (args: string, ctx: ExtensionCommandContext) => Promise<void> = async () => {}
  registerTrackerCommand({
    registerCommand(_name: string, options: { handler: typeof handler }) {
      handler = options.handler
    },
    getCommands: () => [{
      name: 'delegate-open',
      source: 'extension',
      sourceInfo: { path: '/x/pi-squire/src/index.ts' },
    }],
    sendUserMessage: (...args: unknown[]) => messages.push(args),
  } as unknown as ExtensionAPI, () => {})
  f.ctx.isIdle = () => true
  let options: string[] = []
  f.setSelect(async (_title, choices) => {
    options = choices
    return 'worker'
  })
  const before = (await runProgram(['show'], f.env)).stdout
  await handler('open p', f.ctx)
  expect(options).toEqual(['worker', 'review'])
  expect(messages).toEqual([['/delegate-open worker1 --switch', { expandPromptTemplates: true }]])
  f.setSelect(async () => undefined)
  await handler('open p', f.ctx)
  expect(messages).toHaveLength(1)
  expect((await runProgram(['show'], f.env)).stdout).toBe(before)
})

it('manages session guidance deliberately and displays it in the compact overlay', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  await f.run('guidance')
  expect(f.output[0]?.text).toContain('No active guidance')
  await f.run('guidance add Verify decisions before proceeding')
  expect(f.output[0]?.text).toContain('g1')
  await f.run('guidance review')
  expect(f.output[0]?.text).toContain('Verify decisions before proceeding')
  expect(JSON.parse((await runProgram(['guidance-list'], f.env)).stdout)[0].reviewed).toBe(false)
  await f.run('')
  expect(f.output[0]?.text).toContain('Guidance: 1 active; 1 unreviewed')
  await f.run('guidance review g1')
  expect(JSON.parse((await runProgram(['guidance-list'], f.env)).stdout)[0]).toMatchObject({
    status: 'active',
    reviewed: true,
    scope: 'session',
  })
  await f.run('guidance review')
  expect(f.output[0]?.text).toContain('No guidance awaiting review')
  await f.run('guidance review missing')
  expect(f.output[0]?.level).toBe('error')
  await f.run('guidance add')
  expect(f.output[0]?.level).toBe('error')
})

it('guidance views omit inactive entries, bound compact output and escape terminal controls', async () => {
  const f = await fixture()
  await runProgram(['init'], f.env)
  for (let i = 0; i < 5; i++) {
    await runProgram([
      'guidance-add',
      JSON.stringify({ text: `Entry ${i}${i === 4 ? '\u001b[31m' : ''}`, scope: 'session' }),
    ], f.env)
  }
  await runProgram(['guidance-dismiss', 'g4'], f.env)
  await f.run('')
  const compact = f.output[0]!.text
  expect(compact).toContain('4 active; 4 unreviewed')
  expect(compact).toContain('Entry 4')
  expect(compact).not.toContain('Entry 3')
  expect(compact).not.toContain('\u001b[31m')
  expect(compact).toContain('more')
  await f.run('guidance')
  expect(f.output[0]!.text).toContain('Entry 0')
  expect(f.output[0]!.text).not.toContain('Entry 3')
})
