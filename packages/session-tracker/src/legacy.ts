import { z } from 'zod'
import { parseSnapshot as parseCurrentSnapshot, type Snapshot as CurrentSnapshot } from './model.js'
import { patchSchema, snapshotSchema, threadSchema } from './schema.js'

const storedBatchSchema = z.strictObject({
  approved: z.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)),
})
const storedSnapshotSchema = snapshotSchema.extend({ batch: storedBatchSchema.optional() })

const legacySnapshotSchema = storedSnapshotSchema.extend({
  threads: z.array(threadSchema.extend({
    status: z.enum(['planning', 'active', 'parked', 'blocked', 'done']),
  })),
  patches: z.array(
    patchSchema.omit({ needsHuman: true }).extend({
      status: z.enum([
        'planned',
        'ready',
        'implementing',
        'needs-review',
        'reviewing',
        'human-review',
        'agent-reviewed',
        'approved',
        'parked',
        'blocked',
        'needs-feedback',
      ]),
    }),
  ),
})

type Snapshot = z.infer<typeof legacySnapshotSchema>

function stripBatch<T extends { batch?: { approved: string[] }; patches: { id: string }[] }>(
  snapshot: T,
): Omit<T, 'batch'> {
  const patches = new Set(snapshot.patches.map(patch => patch.id))
  const seen = new Set<string>()
  for (const id of snapshot.batch?.approved ?? []) {
    if (!patches.has(id) || seen.has(id)) throw new Error(`Invalid batch patch: ${id}`)
    seen.add(id)
  }
  const { batch: _batch, ...remaining } = snapshot
  return remaining
}

function parseLegacySnapshot(input: unknown): Snapshot {
  const snapshot = legacySnapshotSchema.parse(input)
  for (const { id, status, review } of snapshot.patches) {
    if (
      status === 'approved' && review
      && (review.state !== 'completed' || review.outcome !== 'approved')
    ) {
      throw new Error(`${id}: approved status requires an approved completed review`)
    }
  }
  return snapshot
}

/*
 * Validate the complete historical shape before converting it. This prevents
 * normalization from hiding invalid fields or approval records. Relationships
 * are checked by the current parser after conversion.
 * The fallback is used only for disk reads, never for caller-supplied writes.
 */
export function decodeStoredSnapshot(input: unknown): CurrentSnapshot {
  try {
    return parseCurrentSnapshot(input)
  } catch (currentError) {
    const stored = storedSnapshotSchema.safeParse(input)
    if (stored.success) return parseCurrentSnapshot(stripBatch(stored.data))
    let legacy: Snapshot
    try {
      legacy = parseLegacySnapshot(input)
    } catch {
      throw currentError
    }
    const withoutBatch = stripBatch(legacy)
    const threads = legacy.threads.map(thread => ({
      ...thread,
      status: thread.status === 'planning' ? 'parked' : thread.status,
    }))
    const patches = legacy.patches.map(patch => {
      let status: string
      let needsHuman = false
      switch (patch.status) {
        case 'planned':
          status = 'parked'
          break
        case 'implementing':
        case 'reviewing':
          status = 'active'
          break
        case 'needs-review':
          status = 'ready'
          break
        case 'human-review':
          if (patch.review?.state === 'completed' && patch.review.outcome === 'changes-requested') {
            status = 'ready'
          } else {
            status = 'waiting'
            needsHuman =
              !(patch.review?.state === 'completed' && patch.review.outcome === 'commented')
          }
          break
        case 'needs-feedback':
          status = 'waiting'
          needsHuman = true
          break
        case 'agent-reviewed': {
          const review = patch.review
          if (review?.state === 'open') status = 'waiting'
          else if (review?.state === 'blocked') status = 'blocked'
          else if (review?.state === 'completed' && review.outcome === 'changes-requested') {
            status = 'ready'
          } else if (review?.state === 'completed' && review.outcome === 'commented') {
            status = 'waiting'
          } else if (review?.state === 'superseded' && patch.reviewMode !== 'agent') {
            status = 'parked'
          } else status = 'done'
          break
        }
        case 'approved':
          status = 'done'
          break
        default:
          status = patch.status
      }
      return { ...patch, status, ...(needsHuman ? { needsHuman: true } : {}) }
    })
    return parseCurrentSnapshot({ ...withoutBatch, threads, patches })
  }
}
