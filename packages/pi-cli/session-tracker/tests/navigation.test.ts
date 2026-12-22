import { afterEach, expect, it } from 'vitest'
import { openReview, openWorker } from '../extensions/navigation.js'

const base = 'a'.repeat(40)
const tip = 'b'.repeat(40)
const revision = `${base}..${tip}`
const review = {
  state: 'open' as const,
  handoffId: '00000000-0000-4000-8000-000000000001',
  worktree: '/work tree',
  branch: 'main',
  revision,
  window: 'review',
  checks: 'ok',
  next: 'review',
  lumiere: { target: `commit:${tip}`, windowId: '@4', paneId: '%9' },
}
const oldTmux = process.env.TMUX
afterEach(() => {
  if (oldTmux === undefined) delete process.env.TMUX
  else process.env.TMUX = oldTmux
})

function fixture() {
  process.env.TMUX = '/tmp/tmux-test,1,0'
  const calls: string[][] = []
  let panes = '%9\t@4\t/dev/ttys085\tlumiere\t/work tree\n'
  let ps = `13155 13155 13155 lumiere diff ${revision} --agent-host none\n`
  let sessions = ['$2', '$2']
  const run = async (file: string, args: string[]) => {
    calls.push([file, ...args])
    if (file === 'ps') return ps
    if (args[0] === 'display-message') return `${sessions.shift() ?? '$2'}\n`
    if (args[0] === 'list-panes') return panes
    if (args[0] === 'select-pane' || args[0] === 'select-window') return ''
    throw new Error(`unexpected call ${args}`)
  }
  return {
    calls,
    run,
    setPanes: (value: string) => {
      panes = value
    },
    setPs: (value: string) => {
      ps = value
    },
    setSessions: (value: string[]) => {
      sessions = value
    },
  }
}

it('selects only the verified viewer pane and window in the calling session', async () => {
  const f = fixture()
  await openReview(review, { platform: 'darwin', pane: '%1', run: f.run })
  expect(f.calls.slice(-2)).toEqual([['tmux', 'select-pane', '-t', '%9'], [
    'tmux',
    'select-window',
    '-t',
    '$2:@4',
  ]])
  expect(f.calls.find(call => call[0] === 'ps')).toEqual([
    'ps',
    '-ww',
    '-t',
    '/dev/ttys085',
    '-o',
    'pid=,pgid=,tpgid=,args=',
  ])
})

it('refuses stale pane, wrong range, nonforeground process and changed session without selecting', async () => {
  for (
    const change of [
      (f: ReturnType<typeof fixture>) => f.setPanes('%9\t@8\t/dev/ttys085\tlumiere\t/work tree\n'),
      (f: ReturnType<typeof fixture>) => f.setPanes('%9\t@4\t/dev/ttys085\tlumiere\t/other\n'),
      (f: ReturnType<typeof fixture>) => f.setPanes('%9\t@4\t/dev/ttys085\tzsh\t/work tree\n'),
      (f: ReturnType<typeof fixture>) =>
        f.setPs(`1 1 1 lumiere diff ${base}..${base} --agent-host none\n`),
      (f: ReturnType<typeof fixture>) =>
        f.setPs(`1 1 2 lumiere diff ${revision} --agent-host none\n`),
      (f: ReturnType<typeof fixture>) =>
        f.setPs(
          `1 1 1 lumiere diff ${revision} --agent-host none\n2 1 1 lumiere diff ${revision} --agent-host none\n`,
        ),
      (f: ReturnType<typeof fixture>) => f.setSessions(['$2', '$3']),
    ]
  ) {
    const f = fixture()
    change(f)
    await expect(openReview(review, { platform: 'darwin', pane: '%1', run: f.run })).rejects
      .toThrow()
    expect(f.calls.some(call => call[1]?.startsWith('select-'))).toBe(false)
  }
})

it('accepts the standard live tmux attachment but rejects extra arguments', async () => {
  const f = fixture()
  f.setPs(`13155 13155 13155 lumiere diff ${revision} --agent-host tmux --agent-target %55\n`)
  await openReview(review, { platform: 'darwin', pane: '%1', run: f.run })
  expect(f.calls.slice(-1)[0]).toEqual(['tmux', 'select-window', '-t', '$2:@4'])
  const bad = fixture()
  bad.setPs(
    `13155 13155 13155 lumiere diff ${revision} --agent-host tmux --agent-target %55 --file x\n`,
  )
  await expect(openReview(review, { platform: 'darwin', pane: '%1', run: bad.run })).rejects
    .toThrow()
  expect(bad.calls.some(call => call[1]?.startsWith('select-'))).toBe(false)
})

it('rejects unsafe worker IDs and command collisions rather than sending a prompt', async () => {
  const messages: unknown[] = []
  let commands = [{
    name: 'delegate-open',
    source: 'extension',
    sourceInfo: { path: '/x/pi-squire/src/index.ts' },
  }]
  const pi = {
    getCommands: () => commands,
    sendUserMessage: (...args: unknown[]) => messages.push(args),
  } as unknown as import('@earendil-works/pi-coding-agent').ExtensionAPI
  const ctx = {
    hasUI: true,
    mode: 'tui',
    isIdle: () => true,
  } as unknown as import('@earendil-works/pi-coding-agent').ExtensionCommandContext
  expect(() => openWorker(pi, ctx, 'id --peek')).toThrow()
  commands = [...commands, {
    name: 'delegate-open:1',
    source: 'extension',
    sourceInfo: { path: '/other.ts' },
  }]
  expect(() => openWorker(pi, ctx, 'safe')).toThrow()
  expect(messages).toEqual([])
})
