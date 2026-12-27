import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import { runProgram } from '@good-idea/session-tracker'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import register from '../extensions/command.js'
import { workspace } from '../extensions/workspace.js'

const dirs: string[] = []
const oldAgent = process.env.PI_CODING_AGENT_DIR
const oldMail = process.env.PI_SESSION_MAIL_ROOT
afterEach(async () => {
  if (oldAgent === undefined) delete process.env.PI_CODING_AGENT_DIR
  else process.env.PI_CODING_AGENT_DIR = oldAgent
  if (oldMail === undefined) delete process.env.PI_SESSION_MAIL_ROOT
  else process.env.PI_SESSION_MAIL_ROOT = oldMail
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'tracker-move-'))
  dirs.push(dir)
  process.env.PI_CODING_AGENT_DIR = dir
  process.env.PI_SESSION_MAIL_ROOT = join(dir, 'mail')
  const env = { PI_CODING_AGENT_DIR: dir, PI_SESSION_ID: 'old' }
  expect((await runProgram(['init'], env)).exitCode).toBe(0)
  expect(
    (await runProgram(['thread-create', '{"id":"t","title":"Plan","parent":null}'], env)).exitCode,
  ).toBe(0)
  const messages: string[] = []
  let selection = 'Cancel'
  let onSelect = async () => {}
  let sessionId = 'new'
  const ctx = {
    cwd: dir,
    hasUI: true,
    mode: 'tui',
    sessionManager: { getSessionId: () => sessionId },
    ui: {
      notify: (text: string) => messages.push(text),
      select: async (title: string) => {
        messages.push(title)
        await onSelect()
        return selection
      },
      setStatus: () => {},
    },
  } as unknown as ExtensionCommandContext
  let handler!: (args: string, ctx: ExtensionCommandContext) => Promise<void>
  register({
    registerCommand: (_name: string, options: { handler: typeof handler }) => {
      handler = options.handler
    },
  } as unknown as ExtensionAPI, () => {})
  return {
    dir,
    env,
    messages,
    ctx,
    setSession: (id: string) => {
      sessionId = id
    },
    run: (args: string) => handler(args, ctx),
    select: (value: string) => {
      selection = value
    },
    onSelect: (fn: () => Promise<void>) => {
      onSelect = fn
    },
  }
}

it('previews and cancels without moving; confirmation moves the real tracker', async () => {
  const f = await fixture()
  await f.run('move --from old')
  expect(f.messages.join('\n')).toContain('Revision:')
  expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
  await f.run('move --from old --apply')
  expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
  f.select('Move tracker')
  await f.run('move --from old --apply')
  expect((await runProgram(['show'], f.env)).exitCode).not.toBe(0)
  expect(f.messages.join('\n')).not.toContain('Workspace handoff failed')
  const result = await runProgram(['show'], { ...f.env, PI_SESSION_ID: 'new' })
  expect(JSON.parse(result.stdout).threads[0].title).toBe('Plan')
})

it('refuses a live original and a source changed during confirmation', async () => {
  const f = await fixture()
  f.select('Move tracker')
  const running = join(f.dir, 'mail', 'running')
  await mkdir(running, { recursive: true })
  await writeFile(
    join(running, 'old.json'),
    JSON.stringify({ address: 'old', pid: process.pid, cwd: f.dir }),
  )
  await f.run('move --from old --apply')
  expect(f.messages.join('\n')).toContain('live')
  await rm(join(running, 'old.json'))
  f.onSelect(async () => {
    await runProgram(['thread-create', '{"id":"u","title":"Changed","parent":null}'], f.env)
  })
  await f.run('move --from old --apply')
  expect((await runProgram(['show'], f.env)).exitCode).toBe(0)
  expect((await runProgram(['show'], { ...f.env, PI_SESSION_ID: 'new' })).exitCode).not.toBe(0)
})

it.each([false, true])(
  'moves group across worktrees with no old session header (destination choice: %s)',
  async explicit => {
    const f = await fixture()
    const repo = join(f.dir, 'repo')
    const linked = join(f.dir, 'linked')
    await mkdir(repo)
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' })
    git('init')
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '--allow-empty',
      '-m',
      'initial',
    )
    git('worktree', 'add', '-b', 'destination', linked)
    f.ctx.cwd = repo
    f.setSession('old')
    await f.run('workspace join original owner')
    expect(f.messages).toContain('Workspace group joined')
    f.ctx.cwd = linked
    f.setSession('new')
    if (explicit) await f.run('workspace join chosen destination')
    await f.run('move --from old')
    expect(f.messages.join('\n')).toContain('Threads: 1; work items: 0; focus: none')
    f.select('Move tracker')
    await f.run('move --from old --apply')
    expect(f.messages.join('\n')).toContain('Moved tracker from old to new')
    expect(f.messages.join('\n')).not.toContain('Workspace handoff failed')
    const report = await workspace({
      agentDir: f.dir,
      mailRoot: join(f.dir, 'mail'),
      cwd: linked,
      sessionId: 'new',
    }, { self: true })
    const self = report.agents.find(agent => agent.id === 'new')
    expect(self?.group).toBe(explicit ? 'chosen' : 'original')
    expect(self?.name).toBe(explicit ? 'destination' : 'owner')
  },
)
