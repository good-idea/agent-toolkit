import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  appendFile,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { parseSnapshot, type Snapshot } from './model.js'
import { SNAPSHOT_VERSION } from './schema.js'

class UnsupportedSnapshotVersion extends Error {
  constructor(version: unknown) {
    super(
      `Unsupported snapshot version ${
        String(version)
      }; expected ${SNAPSHOT_VERSION}; no changes made`,
    )
  }
}

function checkSnapshotVersion(snapshot: unknown): void {
  if (
    typeof snapshot === 'object' && snapshot !== null && 'version' in snapshot
    && snapshot.version !== SNAPSHOT_VERSION
  ) {
    throw new UnsupportedSnapshotVersion(snapshot.version)
  }
}

const text = z.string().trim().min(1)
const eventInputSchema = z.strictObject({
  type: text,
  affectedId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/).optional(),
  transition: z.strictObject({ from: text, to: text }).optional(),
  reason: text.optional(),
  reference: text.optional(),
})
const eventSchema = eventInputSchema.extend({
  revision: z.number().int().positive().safe(),
  timestamp: z.iso.datetime(),
})
const envelopeSchema = z.strictObject({
  revision: z.number().int().positive().safe(),
  snapshot: z.unknown(),
})

export type EventInput = z.input<typeof eventInputSchema>
export type StoreEvent = z.output<typeof eventSchema>
export type StoreState = { revision: number; snapshot: Snapshot; events: StoreEvent[] }

/**
 * root must be a private, local directory outside the repository, on a single
 * machine with atomic mkdir. Locks never expire or get stolen. After a crash,
 * manually remove session.lock only after confirming no owner can resume;
 * then read and validate snapshot/history before making further changes.
 */
export function createSessionStore(
  root: string,
  sessionId: string,
  options: { lockTimeoutMs?: number } = {},
) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(sessionId)) {
    throw new Error('Invalid session ID')
  }
  const dir = join(root, sessionId)
  const snapshotPath = join(dir, 'snapshot.json')
  const eventsPath = join(dir, 'events.jsonl')
  const lockPath = join(dir, 'session.lock')
  const lockTimeoutMs = options.lockTimeoutMs ?? 10_000
  if (!Number.isFinite(lockTimeoutMs) || lockTimeoutMs < 0) {
    throw new Error('Invalid lock timeout')
  }

  async function sessionIsAbsent(): Promise<boolean> {
    let path = resolve(dir)
    let missing = false
    while (true) {
      const entry = await lstat(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
        missing = true
        return undefined
      })
      if (entry) {
        // A dangling symlink or non-directory ancestor is malformed, not absent.
        const target = entry.isSymbolicLink() ? await stat(path) : entry
        if (!target.isDirectory()) throw new Error(`Not a directory: ${path}`)
      }
      const parent = dirname(path)
      if (parent === path) return missing
      path = parent
    }
  }

  async function locked<T>(
    action: (markReplaced: () => void, moveLock: (path: string) => void) => Promise<T>,
  ): Promise<T> {
    const deadline = performance.now() + lockTimeoutMs
    while (true) {
      try {
        await mkdir(lockPath, { mode: 0o700 })
        break
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          if (await sessionIsAbsent()) {
            throw new Error('Session directory does not exist', { cause: error })
          }
          throw error
        }
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        const remaining = deadline - performance.now()
        if (remaining <= 0) {
          throw new Error(`Timed out waiting for session lock ${lockPath}; no lock was stolen`)
        }
        await delay(Math.min(50, remaining))
      }
    }
    let replaced = false
    let ownedLock = lockPath
    try {
      try {
        return await action(() => {
          replaced = true
        }, path => {
          ownedLock = path
        })
      } finally {
        await rmdir(ownedLock)
      }
    } catch (error) {
      if (replaced) {
        throw new Error('Snapshot likely committed; re-read the session before retrying', {
          cause: error,
        })
      }
      throw error
    }
  }

  async function readState(): Promise<StoreState> {
    const [snapshotResult, eventsResult] = await Promise.allSettled([
      readFile(snapshotPath, 'utf8'),
      readFile(eventsPath, 'utf8'),
    ])
    const failures = [snapshotResult, eventsResult].filter(result => result.status === 'rejected')
    const otherFailure = failures.find(result =>
      (result.reason as NodeJS.ErrnoException).code !== 'ENOENT'
    )
    if (otherFailure) throw otherFailure.reason
    if (snapshotResult.status === 'rejected' || eventsResult.status === 'rejected') {
      throw new Error('Session snapshot or event history is missing; session is incomplete')
    }
    const rawSnapshot = snapshotResult.value
    const rawEvents = eventsResult.value
    try {
      const envelope = envelopeSchema.parse(JSON.parse(rawSnapshot))
      checkSnapshotVersion(envelope.snapshot)
      const snapshot = parseSnapshot(envelope.snapshot)
      if (!rawEvents.endsWith('\n')) throw new Error('Incomplete JSONL')
      const events = rawEvents.slice(0, -1).split('\n').map(line =>
        eventSchema.parse(JSON.parse(line))
      )
      if (
        events.length !== envelope.revision
        || events.some((event, index) => event.revision !== index + 1)
      ) {
        throw new Error('Snapshot/history revision gap')
      }
      return { revision: envelope.revision, snapshot, events }
    } catch (error) {
      if (error instanceof UnsupportedSnapshotVersion) throw error
      throw new Error(
        'Invalid snapshot or event history (possible revision gap); no changes made',
        { cause: error },
      )
    }
  }

  async function persist(
    snapshot: Snapshot,
    revision: number,
    input: EventInput,
    markReplaced: () => void,
  ): Promise<void> {
    const validatedSnapshot = parseSnapshot(snapshot)
    const event = eventSchema.parse({
      ...eventInputSchema.parse(input),
      revision,
      timestamp: new Date().toISOString(),
    })
    const temp = join(dir, `.snapshot-${randomUUID()}.tmp`)
    let replaced = false
    try {
      await writeFile(
        temp,
        `${JSON.stringify({ revision, snapshot: validatedSnapshot }, null, 2)}\n`,
        {
          mode: 0o600,
          flag: 'wx',
        },
      )
      await rename(temp, snapshotPath)
      replaced = true
      markReplaced()
      await appendFile(eventsPath, `${JSON.stringify(event)}\n`, { mode: 0o600 })
    } catch (error) {
      if (replaced) {
        throw new Error(
          'Snapshot likely committed but event append failed; re-read the session before retrying',
          { cause: error },
        )
      }
      throw error
    } finally {
      await unlink(temp).catch(() => {})
    }
  }

  // The caller supplies a trusted root ancestry. Reject symlinks at the root
  // and session themselves, and require the session's actual spelling.
  async function validateClearPath(): Promise<void> {
    for (const path of [root, dir]) {
      const entry = await lstat(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      })
      if (entry?.isSymbolicLink()) throw new Error(`Unsafe symlink in session path: ${path}`)
      if (entry && !entry.isDirectory()) throw new Error(`Not a directory: ${path}`)
    }
    const names = await readdir(root).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (names && !names.includes(sessionId)) {
      // A case-insensitive filesystem may resolve a differently spelled entry.
      const entry = await lstat(dir).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      })
      if (entry) throw new Error('Session directory name does not exactly match session ID')
    }
  }

  async function move(
    destinationId: string,
    token: string | undefined,
    validate: () => Promise<void>,
  ) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(destinationId)) throw new Error('Invalid session ID')
    if (destinationId === sessionId) throw new Error('Cannot move a session to itself')
    const destination = join(root, destinationId)
    await validate()
    await validateClearPath()
    const original = await open(
      dir,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    )
    try {
      const identity = await original.stat({ bigint: true })
      return await locked(async (_markReplaced, moveLock) => {
        await validate()
        await validateClearPath()
        const current = await lstat(dir, { bigint: true })
        if (current.dev !== identity.dev || current.ino !== identity.ino) {
          throw new Error('Session directory changed while waiting for lock')
        }
        // lstat also catches differently spelled aliases on case-insensitive filesystems.
        const existing = await lstat(destination).catch((error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return undefined
          throw error
        })
        if (existing) throw new Error('Destination already exists')
        const state = await readState()
        const confirmation = createHash('sha256').update(JSON.stringify({
          source: sessionId,
          destination: destinationId,
          dev: String(current.dev),
          ino: String(current.ino),
          state,
        })).digest('hex')
        if (token !== undefined) {
          if (token !== confirmation) throw new Error('Move preview is stale')
          await mkdir(destination, { mode: 0o700 })
          const reservation = await lstat(destination, { bigint: true })
          try {
            await rename(dir, destination)
          } catch (error) {
            const entry = await lstat(destination, { bigint: true }).catch(() => undefined)
            if (entry && entry.dev === reservation.dev && entry.ino === reservation.ino) {
              await rmdir(destination).catch(() => {})
            }
            throw error
          }
          moveLock(join(destination, 'session.lock'))
        }
        return { token: confirmation, revision: state.revision, snapshot: state.snapshot }
      })
    } finally {
      await original.close()
    }
  }

  return {
    previewMove(destinationId: string, validate: () => Promise<void>) {
      return move(destinationId, undefined, validate)
    },
    moveTo(destinationId: string, token: string, validate: () => Promise<void>) {
      if (typeof token !== 'string') throw new Error('Move token is required')
      return move(destinationId, token, validate)
    },
    async clear(
      confirmation: string,
      expectedIdentity?: { dev: bigint; ino: bigint },
    ): Promise<void> {
      if (confirmation !== sessionId) throw new Error('Session ID confirmation does not match')
      await validateClearPath()
      const original = await open(
        dir,
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
      )
        .catch(async (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT' && await sessionIsAbsent()) {
            throw new Error('Session directory does not exist', { cause: error })
          }
          throw error
        })
      let detached: string | undefined
      try {
        const identity = await original.stat({ bigint: true })
        await locked(async (_markReplaced, moveLock) => {
          await validateClearPath()
          const current = await lstat(dir, { bigint: true })
          if (current.dev !== identity.dev || current.ino !== identity.ino) {
            throw new Error('Session directory changed while waiting for lock; no changes made')
          }
          if (
            expectedIdentity
            && (current.dev !== expectedIdentity.dev || current.ino !== expectedIdentity.ino)
          ) {
            throw new Error('Session directory changed since confirmation; no changes made')
          }
          // Refuse to clear unsupported snapshots, even when confirmation is explicit.
          const raw = await readFile(snapshotPath, 'utf8').catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return undefined
            throw error
          })
          if (raw !== undefined) {
            const envelope = envelopeSchema.parse(JSON.parse(raw))
            checkSnapshotVersion(envelope.snapshot)
            parseSnapshot(envelope.snapshot)
          }
          // Reserve a unique non-session container; rename never replaces another tracker.
          const container = join(root, `.clear-${randomUUID()}`)
          await mkdir(container, { mode: 0o700 })
          const destination = join(container, 'session')
          try {
            await rename(dir, destination)
          } catch (error) {
            await rmdir(container)
            throw error
          }
          moveLock(join(destination, 'session.lock'))
          detached = container
        })
        // Never remove the original path: a new session may already exist there.
        if (detached) await rm(detached, { recursive: true })
      } catch (error) {
        if (detached) {
          throw new Error(`Session detached but cleanup failed at ${detached}`, { cause: error })
        }
        throw error
      } finally {
        await original.close()
      }
    },
    async init(snapshot: Snapshot, event: EventInput): Promise<StoreState> {
      const initialSnapshot = parseSnapshot(snapshot)
      eventInputSchema.parse(event)
      await mkdir(root, { recursive: true, mode: 0o700 })
      await mkdir(dir, { mode: 0o700 })
      return locked(async markReplaced => {
        // Exclusive creation reserves both names; never overwrite a partial initialization.
        await writeFile(snapshotPath, '', { flag: 'wx', mode: 0o600 })
        await writeFile(eventsPath, '', { flag: 'wx', mode: 0o600 })
        await persist(initialSnapshot, 1, event, markReplaced)
        return readState()
      })
    },
    async read(): Promise<StoreState> {
      return locked(readState)
    },
    async update(
      change: (snapshot: Snapshot) =>
        | { snapshot: Snapshot; event: EventInput }
        | Promise<{ snapshot: Snapshot; event: EventInput }>,
    ): Promise<StoreState> {
      return locked(async markReplaced => {
        const current = await readState()
        const next = await change(current.snapshot)
        await persist(next.snapshot, current.revision + 1, next.event, markReplaced)
        return readState()
      })
    },
  }
}
