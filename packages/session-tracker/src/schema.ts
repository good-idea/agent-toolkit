import { isAbsolute } from 'node:path'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
const text = z.string().trim().min(1)
const briefNote = text.max(240).refine(note => !/[\r\n]/.test(note), 'Use one line')
const fields = {
  id,
  title: text,
  parent: id.optional(),
  dependsOn: z.array(id).optional(),
  source: text.optional(),
  statusNote: briefNote.optional(),
  next: text.optional(),
  references: z.array(text).optional(),
}

export const statusSchema = z.enum(['ready', 'active', 'waiting', 'blocked', 'parked', 'done'])

export const threadSchema = z.strictObject({
  ...fields,
  raisedDuring: id.optional(),
  status: statusSchema,
})

// Existing snapshots can still contain raisedDuring and omit parent on roots.
export const threadCreateSchema = threadSchema.omit({ raisedDuring: true }).extend({
  id: id.optional(),
  parent: id.nullable(),
  status: statusSchema.default('ready'),
})

const absolutePath = text.refine(isAbsolute, 'Must be an absolute path')
const revision = text.regex(
  /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?:\.\.(?:[0-9a-f]{40}|[0-9a-f]{64}))?$/,
  'Use a full lowercase SHA or full base..tip',
)
const lumiere = z.strictObject({
  target: text.regex(/^commit:(?:[0-9a-f]{40}|[0-9a-f]{64})$/),
  windowId: text.regex(/^@[0-9]+$/),
  paneId: text.regex(/^%[0-9]+$/),
})
const reviewDetails = {
  handoffId: z.uuid(),
  worktree: absolutePath,
  branch: text,
  revision,
  window: text,
  checks: text,
  next: text,
}
const openLumiereReview = z.strictObject({ state: z.literal('open'), ...reviewDetails, lumiere })
export const completedReview = z.strictObject({
  state: z.literal('completed'),
  ...reviewDetails,
  lumiere,
  outcome: z.enum(['approved', 'changes-requested', 'commented']),
})
export const blockedReview = z.strictObject({
  state: z.literal('blocked'),
  worktree: absolutePath,
  branch: text,
  revision: revision.optional(),
  window: text.optional(),
  checks: text,
  next: text,
  reason: text,
  humanAction: text.optional(),
})
const reviewSchema = z.union([
  blockedReview,
  openLumiereReview,
  completedReview,
  z.strictObject({
    state: z.literal('superseded'),
    previous: z.union([
      blockedReview,
      openLumiereReview,
      completedReview,
    ]),
    next: text,
  }),
])

export const workItemSchema = z.strictObject({
  ...fields,
  thread: id,
  worker: z.strictObject({ delegationId: id, sessionId: z.uuid() }).optional(),
  reviewMode: z.enum(['agent', 'human']).optional(),
  review: reviewSchema.optional(),
  standalone: z.boolean().optional(),
  companions: z.array(id).optional(),
  needsHuman: z.boolean().optional(),
  status: statusSchema,
})

export const guidanceSchema = z.strictObject({
  id,
  text: briefNote,
  scope: briefNote,
  references: z.array(text).optional(),
  source: text.optional(),
  status: z.enum(['active', 'superseded', 'dismissed']),
  reviewed: z.boolean(),
})

export const SNAPSHOT_VERSION = 2

export const snapshotSchema = z.strictObject({
  version: z.literal(SNAPSHOT_VERSION),
  focus: id.nullable(),
  returnTo: z.array(id),
  threads: z.array(threadSchema),
  workItems: z.array(workItemSchema),
  guidance: z.array(guidanceSchema).optional(),
})

export type Snapshot = z.infer<typeof snapshotSchema>

/*
 * Reject loops in parent and dependency relationships.
 * For example, A waits on B and B waits on A is a cycle, but two workItems
 * waiting on C share a dependency and are valid.
 */
function checkCycles(
  graph: ReadonlyMap<string, readonly string[]>,
  relationship: string,
): void {
  const fullyChecked = new Set<string>()
  const currentPath = new Set<string>()

  /*
   * Explore one node's outgoing links, distinguishing an active loop from
   * a node already proved safe through an earlier path.
   */
  function visit(node: string): void {
    if (currentPath.has(node)) throw new Error(`${relationship} cycle at ${node}`)
    if (fullyChecked.has(node)) return

    currentPath.add(node)
    for (const target of graph.get(node) ?? []) visit(target)
    currentPath.delete(node)
    fullyChecked.add(node)
  }

  for (const node of graph.keys()) visit(node)
}

/*
 * Check that each thread's parent and originating-thread references exist,
 * and that its originating thread is not itself.
 */
function validateThreads(
  snapshot: Snapshot,
  threads: Map<string, Snapshot['threads'][number]>,
): void {
  for (const { id, parent, raisedDuring } of snapshot.threads) {
    if (parent && !threads.has(parent)) throw new Error(`${id}: unknown parent thread ${parent}`)
    if (raisedDuring && (!threads.has(raisedDuring) || raisedDuring === id)) {
      throw new Error(`${id}: invalid raisedDuring thread ${raisedDuring}`)
    }
  }
}

/*
 * Check workItem-specific references and constraints, including thread ownership
 * and companion uniqueness; if a review is present, it must support approval.
 */
function validateWorkItems(
  snapshot: Snapshot,
  threads: Map<string, Snapshot['threads'][number]>,
  workItems: Map<string, Snapshot['workItems'][number]>,
): void {
  for (
    const { id, thread, parent, companions, standalone, status, review, reviewMode, needsHuman }
      of snapshot.workItems
  ) {
    const handoff = review?.state === 'superseded' ? review.previous : review
    if (handoff && handoff.state !== 'blocked') {
      const parts = handoff.revision.split('..')
      if (
        parts.length !== 2 || parts[0]!.length !== parts[1]!.length
        || handoff.lumiere.target !== `commit:${parts[1]}`
      ) {
        throw new Error(`${id}: Lumiere requires a full base..tip matching its target`)
      }
    }
    if (needsHuman && status !== 'waiting') {
      throw new Error(`${id}: needsHuman requires waiting status`)
    }
    if (
      status === 'done' && review && (
        review.state === 'open' || review.state === 'blocked'
        || (review.state === 'completed' && review.outcome === 'changes-requested')
        || (review.state === 'superseded' && reviewMode !== 'agent')
      )
    ) {
      throw new Error(`${id}: done status conflicts with review handoff`)
    }
    if (!threads.has(thread)) throw new Error(`${id}: unknown thread ${thread}`)
    if (parent && workItems.get(parent)?.thread !== thread) {
      throw new Error(`${id}: parent WorkItem ${parent} must belong to ${thread}`)
    }
    if (standalone && companions?.length) {
      throw new Error(`${id}: standalone WorkItems cannot have companions`)
    }
    const seenCompanions = new Set<string>()
    for (const companion of companions ?? []) {
      if (companion === id || seenCompanions.has(companion) || !workItems.has(companion)) {
        throw new Error(`${id}: invalid companion WorkItem ${companion}`)
      }
      seenCompanions.add(companion)
    }
  }
}

/*
 * Validate IDs and cross-record relationships before checking navigation
 * state.
 */
function validateRelationships(snapshot: Snapshot): void {
  const threads = new Map(snapshot.threads.map(thread => [thread.id, thread]))
  const workItems = new Map(snapshot.workItems.map(workItem => [workItem.id, workItem]))
  const records = [...snapshot.threads, ...snapshot.workItems]
  const ids = new Set<string>()

  for (const record of records) {
    if (ids.has(record.id)) throw new Error(`Duplicate ID: ${record.id}`)
    ids.add(record.id)
  }

  const guidanceIds = new Set<string>()
  for (const item of snapshot.guidance ?? []) {
    if (guidanceIds.has(item.id)) throw new Error(`Duplicate guidance ID: ${item.id}`)
    guidanceIds.add(item.id)
  }

  validateThreads(snapshot, threads)
  validateWorkItems(snapshot, threads, workItems)

  for (const { id, dependsOn } of records) {
    for (const dependency of dependsOn ?? []) {
      if (!ids.has(dependency)) throw new Error(`${id}: unknown dependency ${dependency}`)
    }
  }
  checkCycles(new Map(records.map(({ id, parent }) => [id, parent ? [parent] : []])), 'Parent')
  checkCycles(new Map(records.map(({ id, dependsOn }) => [id, dependsOn ?? []])), 'Dependency')

  validateNavigation(snapshot, threads)
}

/*
 * Ensure focus and its return trail are valid threads.
 */
function validateNavigation(
  snapshot: Snapshot,
  threads: Map<string, Snapshot['threads'][number]>,
): void {
  const { focus, returnTo } = snapshot
  if (focus && !threads.has(focus)) throw new Error(`Unknown focus thread: ${focus}`)
  const trail = new Set(focus ? [focus] : [])
  for (const target of returnTo) {
    if (!threads.has(target) || trail.has(target)) {
      throw new Error(`Invalid returnTo thread: ${target}`)
    }
    trail.add(target)
  }
}

/*
 * Parse unknown input into the versioned snapshot shape—the tracker's current
 * state, not its event history—then enforce cross-record relationships.
 */
export function parseSnapshot(input: unknown): Snapshot {
  const result = snapshotSchema.safeParse(input)
  if (!result.success) {
    const issues = result.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`)
    throw new Error(`Invalid snapshot: ${issues.join('; ')}`)
  }

  validateRelationships(result.data)
  return result.data
}
