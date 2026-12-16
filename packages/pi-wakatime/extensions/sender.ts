import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { Heartbeat } from './activity.js'

const exec = promisify(execFile)
const MAX_PENDING = 16

export function heartbeatArgs(heartbeat: Heartbeat) {
  // The CLI preserves the extension when obfuscating filenames. Put the label
  // in the stem so filename privacy can hide it.
  return [
    '--entity',
    path.join(heartbeat.cwd, `.pi-activity-${heartbeat.label}.wakatime`),
    '--entity-type',
    'file',
    '--is-unsaved-entity',
    '--plugin',
    'pi-coding-agent/1 pi-wakatime-activity/0.1.0',
    '--time',
    String(heartbeat.time / 1000),
    '--sync-ai-disabled',
  ]
}

export async function sendHeartbeat(heartbeat: Heartbeat, signal: AbortSignal) {
  const cli = process.platform === 'win32' ? 'wakatime-cli.exe' : 'wakatime-cli'
  const args = heartbeatArgs(heartbeat)
  const options = {
    cwd: heartbeat.cwd,
    timeout: 15_000,
    maxBuffer: 65_536,
    signal,
    killSignal: 'SIGKILL',
  } as const
  try {
    await exec(cli, args, options)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || signal.aborted) throw error
    const home = process.env.WAKATIME_HOME || homedir()
    await exec(path.resolve(home, '.wakatime', cli), args, options)
  }
}

export type DeliveryIssue = 'missing-cli' | 'send-failed' | 'overflow'

export function createSender(
  warn: (issue: DeliveryIssue) => void,
  deliver = sendHeartbeat,
  shutdownGraceMs = 2000,
) {
  const pending: Heartbeat[] = []
  const controller = new AbortController()
  const reported = new Set<DeliveryIssue>()
  let running: Promise<void> | undefined
  let closing: Promise<void> | undefined

  function warnOnce(issue: DeliveryIssue) {
    if (reported.has(issue)) return
    reported.add(issue)
    warn(issue)
  }

  async function drain() {
    try {
      while (!controller.signal.aborted) {
        const heartbeat = pending.shift()
        if (!heartbeat) return
        try {
          await deliver(heartbeat, controller.signal)
        } catch (error) {
          if (!closing) {
            warnOnce(
              (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing-cli' : 'send-failed',
            )
          }
        }
      }
    } finally {
      running = undefined
    }
  }

  return {
    enqueue(heartbeat: Heartbeat) {
      if (closing) return
      if (pending.length >= MAX_PENDING) {
        warnOnce('overflow')
        return
      }
      pending.push(heartbeat)
      running ??= Promise.resolve().then(drain)
    },
    close() {
      closing ??= (async () => {
        if (!running) return
        const timer = setTimeout(() => {
          pending.length = 0
          controller.abort()
        }, shutdownGraceMs)
        try {
          await running
        } finally {
          clearTimeout(timer)
        }
      })()
      return closing
    },
  }
}
