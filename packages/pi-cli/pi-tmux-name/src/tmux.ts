import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const windowFormat = '#{pane_id}\t#{window_id}\t#{automatic-rename}\t#{window_name}'

export type GenericWindow = {
  id: string
  name: 'node' | 'pi'
  automaticRename: '0' | '1'
}

export function isGenericName(name: string): name is GenericWindow['name'] {
  return name === 'node' || name === 'pi'
}

export function isLabel(text: string) {
  return text.length <= 24 && /^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*){0,2}$/.test(text)
    && text !== 'unclear' && !isGenericName(text)
}

async function tmux(args: string[], signal: AbortSignal) {
  const { stdout } = await exec('tmux', args, { signal, timeout: 1000, maxBuffer: 4096 })
  return stdout
}

export async function readGenericWindow(
  pane: string,
  signal: AbortSignal,
): Promise<GenericWindow | undefined> {
  const output = await tmux(['display-message', '-p', '-t', pane, windowFormat], signal)
  const [actualPane, id, automaticRename, name, extra] = output.replace(/\n$/, '').split('\t')
  if (
    actualPane !== pane || !id || !/^@\d+$/.test(id)
    || (automaticRename !== '0' && automaticRename !== '1')
    || !name || !isGenericName(name) || extra !== undefined
  ) return
  return { id, automaticRename, name }
}

export async function renameIfUnchanged(
  pane: string,
  window: GenericWindow,
  label: string,
  signal: AbortSignal,
) {
  // A single tmux queue item checks and renames with no intervening client round trip.
  // -F evaluates a tmux format, not a shell. The branch is a tmux command with
  // a validated ID and label as its arguments.
  const { id, automaticRename, name } = window
  const matches = '#{&&:#{==:#{pane_id},' + pane + '},'
    + '#{&&:#{==:#{window_id},' + id + '},'
    + '#{&&:#{==:#{window_name},' + name + '},#{==:#{automatic-rename},' + automaticRename + '}}}}'
  await tmux(['if-shell', '-F', '-t', pane, matches, `rename-window -t ${id} ${label}`], signal)
}
