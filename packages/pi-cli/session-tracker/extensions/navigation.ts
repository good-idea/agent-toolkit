import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import type { Snapshot } from '@good-idea/session-tracker'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
type Review = Extract<
  NonNullable<Snapshot['workItems'][number]['review']>,
  { state: 'open'; lumiere: unknown }
>
type Run = (file: string, args: string[]) => Promise<string>
const run: Run = async (file, args) =>
  (await exec(file, args, { timeout: 5000, maxBuffer: 1024 * 1024 })).stdout

/* Never dispatch a slash message unless its exact unsuffixed command is Squire's. */
export function openWorker(pi: ExtensionAPI, ctx: ExtensionCommandContext, id: string): void {
  if (!ctx.hasUI || ctx.mode !== 'tui' || !ctx.isIdle()) {
    throw new Error('Open a worker from an idle interactive Pi TUI')
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) {
    throw new Error('Invalid worker delegation ID; inspect the tracker record')
  }
  const commands = pi.getCommands().filter(command =>
    /^delegate-open(?::[0-9]+)?$/.test(command.name)
  )
  const command = commands[0]
  if (
    commands.length !== 1 || command?.name !== 'delegate-open' || command.source !== 'extension'
    || !/(?:^|\/)pi-squire\/src\/index\.(?:ts|js)$/.test(command.sourceInfo.path)
  ) {
    throw new Error(
      'Squire /delegate-open is unavailable or ambiguous; load Squire and check command conflicts',
    )
  }
  pi.sendUserMessage(`/delegate-open ${id} --switch`, { expandPromptTemplates: true })
}

/* Only the recorded pane in the caller's current tmux session can be selected. */
export async function openReview(
  review: Review,
  options: { platform?: string; pane?: string; run?: Run } = {},
): Promise<void> {
  const invoke = options.run ?? run
  const pane = options.pane ?? process.env.TMUX_PANE
  if (
    (options.platform ?? process.platform) !== 'darwin' || !pane || !/^%[0-9]+$/.test(pane)
    || !process.env.TMUX
  ) {
    throw new Error('Review navigation requires macOS inside the current tmux session')
  }
  const { lumiere, revision, worktree } = review
  if (
    !/^[0-9a-f]{40}(?:[0-9a-f]{24})?\.\.[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(revision)
    || lumiere.target !== `commit:${revision.split('..')[1]}`
  ) {
    throw new Error('Review has an invalid pinned range or target; inspect the handoff')
  }
  const sessionId = async () =>
    (await invoke('tmux', ['display-message', '-p', '-t', pane, '#{session_id}'])).trim()
  const session = await sessionId()
  if (!/^\$[0-9]+$/.test(session)) throw new Error('Cannot identify current tmux session')
  const format =
    '#{pane_id}\t#{window_id}\t#{pane_tty}\t#{pane_current_command}\t#{pane_current_path}'
  const locate = async () => {
    const lines = (await invoke('tmux', ['list-panes', '-s', '-t', session, '-F', format]))
      .trimEnd().split('\n')
    const matches = lines.map(line => line.split('\t')).filter(fields =>
      fields[0] === lumiere.paneId
    )
    if (matches.length !== 1) {
      throw new Error(
        'Review pane is missing or ambiguous in the current tmux session; inspect the handoff',
      )
    }
    const [id, window, tty, command, cwd] = matches[0]!
    if (
      matches[0]!.length !== 5 || id !== lumiere.paneId || window !== lumiere.windowId || !tty
      || !/^\/dev\/ttys[0-9]+$/.test(tty) || command !== 'lumiere' || cwd !== worktree
    ) {
      throw new Error(
        'Review pane is stale or does not match its worktree and viewer; inspect the handoff',
      )
    }
    return tty
  }
  const tty = await locate()
  const processes = await invoke('ps', ['-ww', '-t', tty, '-o', 'pid=,pgid=,tpgid=,args='])
  const foreground = processes.trim().split('\n').map(line =>
    /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line)
  ).filter(match => match && match[2] === match[3])
  const expected = `lumiere diff ${revision} --agent-host none`
  if (
    foreground.length !== 1
    || !(foreground[0]![4] === expected
      || new RegExp(
        `^lumiere diff ${
          revision.replace('..', '\\.\\.')
        } --agent-host tmux --agent-target %[0-9]+$`,
      ).test(foreground[0]![4]!))
  ) {
    throw new Error(
      'Review viewer is not a unique foreground Lumiere with the pinned range; inspect the handoff',
    )
  }
  if (await sessionId() !== session || await locate() !== tty) {
    throw new Error('Review pane changed during verification; retry')
  }
  await invoke('tmux', ['select-pane', '-t', lumiere.paneId])
  await invoke('tmux', ['select-window', '-t', `${session}:${lumiere.windowId}`])
}
