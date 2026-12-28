import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import type { TmuxTrackerStatus } from './tmux-status.js'

const run = promisify(execFile)
const renewMs = 10_000
const leaseSeconds = 30
const ownerOption = '@pi-tracker-owner'
const stateOption = '@pi-tracker-state'
const leaseOption = '@pi-tracker-until'

export function createTmuxBadge(env: NodeJS.ProcessEnv = process.env) {
  const pane = env.TMUX_PANE
  const socket = env.TMUX?.match(/^(.+),\d+,\d+$/)?.[1]
  if (!socket || !pane || !/^%\d+$/.test(pane)) return

  const targetPane = pane
  const baseArgs = ['-S', socket]
  const owner = randomUUID()
  const isOwner = `#{==:#{${ownerOption}},${owner}}`
  let window: string | undefined
  let state: TmuxTrackerStatus | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Promise<void> | undefined
  let revision = 0
  let closed = false

  async function tmux(...args: string[]) {
    const { stdout } = await run('tmux', [...baseArgs, ...args], {
      timeout: 1_000,
      maxBuffer: 4_096,
    })
    return stdout.trim()
  }

  async function clearWindow() {
    const target = window
    window = undefined
    if (!target) return
    const clear = [stateOption, leaseOption, ownerOption].map(
      option => `set-option -wqu -t ${target} ${option}`,
    ).join(' ; ')
    await tmux('if-shell', '-F', '-t', target, isOwner, clear).catch(() => {})
  }

  const sameTarget = (id: string) => `#{&&:#{==:#{pane_id},${targetPane}},#{==:#{window_id},${id}}}`

  async function sync(started: number) {
    const next = state
    if (!next) return clearWindow()

    const target = await tmux('display-message', '-p', '-t', targetPane, '#{pane_id} #{window_id}')
      .then(output => output.match(/^(%\d+) (@\d+)$/))
      .catch(() => undefined)
    const id = target?.[2]
    if (target?.[1] !== targetPane || !id) return clearWindow()
    if (id !== window) await clearWindow()
    if (closed || revision !== started) return

    const now = Math.floor(Date.now() / 1_000)
    const expired = `#{e|<=:#{${leaseOption}},${now}}`
    const free = `#{||:#{==:#{${ownerOption}},},${expired}}`
    const canWrite = `#{&&:${sameTarget(id)},#{||:${isOwner},${free}}}`
    // The check and writes run on tmux's command queue, not in a shell. Only
    // validated IDs, a UUID, a fixed status, and an integer enter its commands.
    const write = [
      `set-option -wq -t ${id} ${ownerOption} ${owner}`,
      `set-option -wq -t ${id} ${leaseOption} ${now + leaseSeconds}`,
      `set-option -wq -t ${id} ${stateOption} ${next}`,
    ].join(' ; ')
    window = id
    await tmux('if-shell', '-F', '-t', targetPane, canWrite, write)
  }

  function flush() {
    if (closed || pending) return
    const started = revision
    pending = sync(started).catch(() => {
      // Missing or unavailable tmux must not interfere with the tracker.
    }).finally(() => {
      pending = undefined
      if (closed) return
      if (revision !== started) flush()
      else if (state) {
        timer = setTimeout(flush, renewMs)
        timer.unref()
      }
    })
  }

  return {
    set(next: TmuxTrackerStatus | undefined) {
      if (closed || next === state) return pending
      state = next
      revision++
      clearTimeout(timer)
      flush()
      return pending
    },
    async close() {
      closed = true
      clearTimeout(timer)
      await pending
      await clearWindow()
    },
  }
}
