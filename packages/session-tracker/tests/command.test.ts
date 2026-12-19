import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import { mkdtemp, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import registerTrackerCommand from '../extensions/command.js'
import { runProgram } from '../program.js'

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
    sessionManager: { getSessionId: () => sessionId },
    ui: {
      notify: (text: string, level?: string) => output.push({ text, level }),
      select: (title: string, options: string[]) => select(title, options),
      setStatus: () => {},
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
  registerTrackerCommand(pi)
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
    `thread-create '{"id":"01","title":"Say \\"hello\\" here","status":"active"}' --reason 'start work'`,
  )
  expect(f.output.some(item => item.level === 'error')).toBe(false)
  const show = await runProgram(['show'], f.env)
  expect(JSON.parse(show.stdout).threads[0].title).toBe('Say "hello" here')
  await f.run('')
  expect(f.output.map(item => item.text).join('\n')).toContain('Say "hello" here')
  await f.run('show')
  expect(JSON.parse(f.output[0]!.text).threads[0].id).toBe('01')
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
  await f.run(`thread-create '{"id":"clear","title":"Work","status":"active"}' --reason clear`)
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
        ['thread-create', '{"id":"new","title":"Replacement","status":"active"}'],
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
