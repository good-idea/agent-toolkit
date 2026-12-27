import { type ExtensionContext, getAgentDir } from '@earendil-works/pi-coding-agent'
import { constants } from 'node:fs'
import { open, readdir } from 'node:fs/promises'
import { join } from 'node:path'

export const activityType = 'session-tracker-activity'
const logWindow = 64 * 1024

type Activity = 'running' | 'settled' | 'aborted'

export function activity(entry: unknown, sessionId: string): Activity | undefined {
  if (
    typeof entry !== 'object' || entry === null || !('type' in entry)
    || entry.type !== 'custom' || !('customType' in entry) || entry.customType !== activityType
    || !('data' in entry) || typeof entry.data !== 'object' || entry.data === null
    || !('sessionId' in entry.data) || entry.data.sessionId !== sessionId
    || !('state' in entry.data)
  ) {
    return undefined
  }
  const state = entry.data.state
  if (state === 'running' || state === 'settled' || state === 'aborted') return state
}

/** Locate only the attached sessions; don't parse every transcript to discover them. */
export async function workerLogs(ctx: ExtensionContext, sessionIds: Set<string>) {
  const sessions = join(getAgentDir(), 'sessions')
  const dirs = new Set([ctx.sessionManager.getSessionDir(), sessions])
  for (const entry of await entries(sessions)) {
    if (entry.isDirectory()) dirs.add(join(sessions, entry.name))
  }
  const paths = new Map<string, string | undefined>()
  for (const dir of dirs) {
    for (const entry of await entries(dir)) {
      if (!entry.isFile()) continue
      const id = /_([^_]+)\.jsonl$/.exec(entry.name)?.[1]
      if (!id || !sessionIds.has(id)) continue
      // Multiple candidates are ambiguous: do not decide which is live.
      paths.set(id, paths.has(id) ? undefined : join(dir, entry.name))
    }
  }
  return paths
}

async function entries(dir: string) {
  try {
    return await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

/** Lack of recent writes alone cannot distinguish settlement from a long tool call. */
export async function workerSettled(path: string, sessionId: string, quietSince: number) {
  try {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const before = await file.stat()
      if (!before.isFile() || before.mtimeMs > quietSince) return false

      const header = Buffer.alloc(Math.min(4096, before.size))
      const first = await file.read(header, 0, header.length, 0)
      const newline = header.indexOf(10)
      if (newline < 0 || newline >= first.bytesRead) return false
      const identity = JSON.parse(header.toString('utf8', 0, newline))
      if (identity?.type !== 'session' || identity.id !== sessionId) return false

      // The final complete entry must be the worker's own settled marker.
      // Later traffic, partial writes, and missing markers are not proof of settlement.
      const tail = Buffer.alloc(Math.min(logWindow, before.size))
      const read = await file.read(tail, 0, tail.length, before.size - tail.length)
      const after = await file.stat()
      if (
        read.bytesRead !== tail.length || before.size !== after.size
        || before.mtimeMs !== after.mtimeMs || tail.at(-1) !== 10
      ) return false
      const start = tail.lastIndexOf(10, tail.length - 2)
      if (start < 0) return false
      const last = JSON.parse(tail.toString('utf8', start + 1, tail.length - 1))
      return activity(last, sessionId) === 'settled' && Date.parse(last.timestamp) <= quietSince
    } finally {
      await file.close()
    }
  } catch {
    return false
  }
}
