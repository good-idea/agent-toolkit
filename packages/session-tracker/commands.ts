import { randomUUID } from 'node:crypto'
import { parseSnapshot, type Snapshot } from './model.js'
import type { EventInput } from './store.js'

export type MutationCommand = {
  type:
    | 'thread-create'
    | 'thread-update'
    | 'patch-create'
    | 'patch-update'
    | 'review-set'
    | 'review-complete'
    | 'focus'
    | 'return'
    | 'batch-authorize'
    | 'batch-clear'
  id?: string
  data?: Record<string, unknown>
  reason?: string
  reference?: string
}

type Transition = NonNullable<EventInput['transition']>
type Change = { snapshot: Snapshot; affectedId: string; transition: Transition }
type RecordCommand = 'thread-create' | 'thread-update' | 'patch-create' | 'patch-update'
type ReviewCommand = 'review-set' | 'review-complete'
type BatchCommand = 'batch-authorize' | 'batch-clear'

/*
 * Reject non-object command payloads before examining their fields.
 */
function requireData(data: MutationCommand['data']): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Expected a JSON object')
  }
  return data
}

/*
 * Select saved fields for history, representing removed fields explicitly.
 */
function selectedFields(record: object, keys: string[]): Record<string, unknown> {
  const entries = new Map(Object.entries(record))
  return Object.fromEntries(keys.map(key => [key, entries.get(key) ?? null]))
}

/*
 * Create or update a thread or patch, then describe the validated saved fields.
 */
function changeRecord(
  snapshot: Snapshot,
  type: RecordCommand,
  data: Record<string, unknown>,
  id: string,
): Change {
  const create = type.endsWith('-create')
  const thread = type.startsWith('thread-')
  if (type === 'patch-create' && 'review' in data) {
    throw new Error('Use review-set to record a handoff')
  }
  const records = thread ? snapshot.threads : snapshot.patches
  let previous: object | undefined
  let reviewSuperseded = false
  let needsHumanCleared = false
  let changed: unknown[]
  if (create) {
    changed = [...records, data]
  } else {
    if ('id' in data || Object.keys(data).length === 0) {
      throw new Error('Updates must contain fields other than id')
    }
    const allowed = new Set([
      'title',
      'parent',
      'dependsOn',
      'source',
      'statusNote',
      'next',
      'references',
      'status',
      ...(thread
        ? ['raisedDuring']
        : ['thread', 'reviewMode', 'standalone', 'companions', 'needsHuman']),
    ])
    for (const key of Object.keys(data)) {
      if (!allowed.has(key)) throw new Error(`Unknown field: ${key}`)
    }
    previous = records.find(record => record.id === id)
    if (!previous) throw new Error(`Unknown ID: ${id}`)
    const patch = type === 'patch-update'
      ? snapshot.patches.find(item => item.id === id)
      : undefined
    const review = patch?.review
    const restarting = patch && typeof data.status === 'string' && data.status !== patch.status
      && (data.status === 'ready' || data.status === 'active' || patch.status === 'done')
    reviewSuperseded = Boolean(
      restarting
        && (review?.state === 'blocked' || review?.state === 'open'
          || review?.state === 'completed'),
    )
    const clearNeedsHuman = patch && data.status !== undefined && data.status !== 'waiting'
      && patch.needsHuman !== undefined && !('needsHuman' in data)
    needsHumanCleared = Boolean(clearNeedsHuman)
    const updated = {
      ...previous,
      ...data,
      ...(clearNeedsHuman ? { needsHuman: undefined } : {}),
      ...(reviewSuperseded
        ? { review: { state: 'superseded', previous: review, next: 'Record a fresh review' } }
        : {}),
    }
    const withoutRemovals = Object.fromEntries(
      Object.entries(updated).filter(([key, value]) => data[key] !== null && value !== undefined),
    )
    changed = records.map(record => record.id === id ? withoutRemovals : record)
  }
  const validated = parseSnapshot(
    thread ? { ...snapshot, threads: changed } : { ...snapshot, patches: changed },
  )
  const saved = (thread ? validated.threads : validated.patches).find(record => record.id === id)!
  const keys = [
    ...Object.keys(data),
    ...(reviewSuperseded ? ['review'] : []),
    ...(needsHumanCleared ? ['needsHuman'] : []),
  ]
  return {
    snapshot: validated,
    affectedId: id,
    transition: {
      from: create ? 'absent' : JSON.stringify(selectedFields(previous!, keys)),
      to: JSON.stringify(create ? saved : selectedFields(saved, keys)),
    },
  }
}

/*
 * Check handoff identity and construct the next review without trusting input
 * fields until the complete snapshot has been validated.
 */
function reviewChange(
  patch: Snapshot['patches'][number],
  type: ReviewCommand,
  data: Record<string, unknown>,
  createId: () => string,
): unknown {
  if (type === 'review-set') {
    if (data.state !== 'blocked' && data.state !== 'open') {
      throw new Error('Expected blocked or open review')
    }
    if ('handoffId' in data) throw new Error('Handoff ID is generated by the tracker')
    return {
      ...patch,
      review: data.state === 'open' ? { ...data, handoffId: createId() } : data,
      status: data.state === 'open' ? 'waiting' : 'blocked',
      needsHuman: undefined,
    }
  }
  if (
    Object.keys(data).some(key =>
      !['handoffId', 'revision', 'tuicrPath', 'outcome', 'next'].includes(key)
    )
  ) {
    throw new Error('Unknown review outcome field')
  }
  const previous = patch.review
  if (
    previous?.state !== 'open' || previous.handoffId !== data.handoffId
    || previous.revision !== data.revision || previous.tuicrPath !== data.tuicrPath
  ) {
    throw new Error('Stale or mismatched review result')
  }
  const status = data.outcome === 'approved'
    ? 'done'
    : data.outcome === 'changes-requested'
    ? 'ready'
    : 'waiting'
  return {
    ...patch,
    status,
    needsHuman: undefined,
    review: { ...previous, state: 'completed', outcome: data.outcome, next: data.next },
  }
}

/*
 * Save a validated handoff and record its actual normalized before/after state.
 */
function changeReview(
  snapshot: Snapshot,
  type: ReviewCommand,
  id: string,
  data: Record<string, unknown>,
  createId: () => string,
): Change {
  const patch = snapshot.patches.find(item => item.id === id)
  if (!patch) throw new Error(`Unknown patch: ${id}`)
  const updated = reviewChange(patch, type, data, createId)
  const validated = parseSnapshot({
    ...snapshot,
    patches: snapshot.patches.map(item => item.id === id ? updated : item),
  })
  const saved = validated.patches.find(item => item.id === id)!
  const before = {
    ...(patch.review ?? { review: null }),
    status: patch.status,
    ...(patch.needsHuman !== undefined ? { needsHuman: patch.needsHuman } : {}),
  }
  const after = {
    ...saved.review,
    status: saved.status,
    ...(saved.needsHuman !== undefined ? { needsHuman: saved.needsHuman } : {}),
  }
  return {
    snapshot: validated,
    affectedId: id,
    transition: { from: JSON.stringify(before), to: JSON.stringify(after) },
  }
}

/*
 * Switch or restore focus while preserving the return trail.
 */
function changeFocus(snapshot: Snapshot, type: 'focus' | 'return', id?: string): Change {
  if (type === 'return') {
    const target = snapshot.returnTo.at(-1)
    if (!target) throw new Error('No return point')
    return {
      snapshot: parseSnapshot({
        ...snapshot,
        focus: target,
        returnTo: snapshot.returnTo.slice(0, -1),
      }),
      affectedId: target,
      transition: { from: snapshot.focus ?? 'none', to: target },
    }
  }
  if (!snapshot.threads.some(thread => thread.id === id)) throw new Error(`Unknown thread: ${id}`)
  if (snapshot.focus === id) throw new Error('Thread is already focused')
  const target = id!
  const trail = snapshot.returnTo.filter(item => item !== target)
  return {
    snapshot: parseSnapshot({
      ...snapshot,
      focus: target,
      returnTo: snapshot.focus ? [...trail, snapshot.focus] : trail,
    }),
    affectedId: target,
    transition: { from: snapshot.focus ?? 'none', to: target },
  }
}

/*
 * Change authorization independently of patch status and review readiness.
 */
function changeBatch(snapshot: Snapshot, type: BatchCommand, id: string): Change {
  if (!snapshot.patches.some(patch => patch.id === id)) throw new Error(`Unknown patch: ${id}`)
  const approved = snapshot.batch?.approved ?? []
  const authorize = type === 'batch-authorize'
  if (authorize && approved.includes(id)) throw new Error('Patch already authorized')
  if (!authorize && !approved.includes(id)) throw new Error('Patch is not authorized')
  const updated = authorize ? [...approved, id] : approved.filter(patch => patch !== id)
  return {
    snapshot: parseSnapshot({ ...snapshot, batch: { approved: updated } }),
    affectedId: id,
    transition: {
      from: authorize ? 'not authorized' : 'authorized',
      to: authorize ? 'authorized' : 'not authorized',
    },
  }
}

/*
 * Route a mutation to its domain and return a validated snapshot with its event
 * for atomic persistence under the store lock; never modify the caller's input.
 */
export function applyCommand(
  snapshot: Snapshot,
  command: MutationCommand,
  deps: { createId?: () => string } = {},
): { snapshot: Snapshot; event: EventInput } {
  const { type, reason, reference } = command
  const data = type === 'thread-create' || type === 'thread-update' || type === 'patch-create'
      || type === 'patch-update' || type === 'review-set' || type === 'review-complete'
    ? requireData(command.data)
    : undefined
  const id = type === 'thread-create' || type === 'patch-create' ? data?.id : command.id
  let change: Change
  if (type === 'return') {
    change = changeFocus(snapshot, type)
  } else {
    if (typeof id !== 'string') throw new Error('Command requires a string id')
    switch (type) {
      case 'thread-create':
      case 'thread-update':
      case 'patch-create':
      case 'patch-update':
        change = changeRecord(snapshot, type, requireData(data), id)
        break
      case 'review-set':
      case 'review-complete':
        change = changeReview(snapshot, type, id, requireData(data), deps.createId ?? randomUUID)
        break
      case 'focus':
        change = changeFocus(snapshot, type, id)
        break
      case 'batch-authorize':
      case 'batch-clear':
        change = changeBatch(snapshot, type, id)
        break
      default:
        throw new Error('Invalid command or arguments; use --help')
    }
  }
  return {
    snapshot: change.snapshot,
    event: {
      type,
      affectedId: change.affectedId,
      transition: change.transition,
      ...(reason !== undefined ? { reason } : {}),
      ...(reference !== undefined ? { reference } : {}),
    },
  }
}
