import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { parseSnapshot, type Snapshot } from './model.js'
import { guidanceSchema, threadCreateSchema } from './schema.js'
import type { EventInput } from './store.js'

export type MutationCommand = {
  type:
    | 'guidance-add'
    | 'guidance-update'
    | 'guidance-review'
    | 'guidance-supersede'
    | 'guidance-dismiss'
    | 'thread-create'
    | 'thread-update'
    | 'work-item-create'
    | 'work-item-update'
    | 'review-set'
    | 'review-complete'
    | 'focus'
    | 'return'
  id?: string
  data?: Record<string, unknown>
  reason?: string
  reference?: string
}

type Transition = NonNullable<EventInput['transition']>
type Change = { snapshot: Snapshot; affectedId: string; transition: Transition }
type RecordCommand = 'thread-create' | 'thread-update' | 'work-item-create' | 'work-item-update'
type ReviewCommand = 'review-set' | 'review-complete'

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
 * Create or update a thread or workItem, then describe the validated saved fields.
 */
function changeRecord(
  snapshot: Snapshot,
  type: RecordCommand,
  data: Record<string, unknown>,
  id: string,
): Change {
  const create = type.endsWith('-create')
  const thread = type.startsWith('thread-')
  if (type === 'work-item-create' && 'review' in data) {
    throw new Error('Use review-set to record a handoff')
  }
  const records = thread ? snapshot.threads : snapshot.workItems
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
        ? []
        : ['thread', 'reviewMode', 'standalone', 'companions', 'needsHuman', 'worker']),
    ])
    for (const key of Object.keys(data)) {
      if (!allowed.has(key)) throw new Error(`Unknown field: ${key}`)
    }
    previous = records.find(record => record.id === id)
    if (!previous) throw new Error(`Unknown ID: ${id}`)
    const workItem = type === 'work-item-update'
      ? snapshot.workItems.find(item => item.id === id)
      : undefined
    const review = workItem?.review
    const restarting = workItem && typeof data.status === 'string'
      && data.status !== workItem.status
      && (data.status === 'ready' || data.status === 'active' || workItem.status === 'done')
    reviewSuperseded = Boolean(
      restarting
        && (review?.state === 'blocked' || review?.state === 'open'
          || review?.state === 'completed'),
    )
    const clearNeedsHuman = workItem && data.status !== undefined && data.status !== 'waiting'
      && workItem.needsHuman !== undefined && !('needsHuman' in data)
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
    thread ? { ...snapshot, threads: changed } : { ...snapshot, workItems: changed },
  )
  const saved = (thread ? validated.threads : validated.workItems).find(record => record.id === id)!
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
  workItem: Snapshot['workItems'][number],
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
      ...workItem,
      review: data.state === 'open' ? { ...data, handoffId: createId() } : data,
      status: data.state === 'open' ? 'waiting' : 'blocked',
      needsHuman: undefined,
    }
  }
  if (
    Object.keys(data).some(key =>
      !['handoffId', 'revision', 'lumiere', 'outcome', 'next'].includes(key)
    )
  ) {
    throw new Error('Unknown review outcome field')
  }
  const previous = workItem.review
  if (
    previous?.state !== 'open' || previous.handoffId !== data.handoffId
    || previous.revision !== data.revision
    || !isDeepStrictEqual(previous.lumiere, data.lumiere)
  ) {
    throw new Error('Stale or mismatched review result')
  }
  const status = data.outcome === 'approved'
    ? 'done'
    : data.outcome === 'changes-requested'
    ? 'ready'
    : 'waiting'
  return {
    ...workItem,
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
  const workItem = snapshot.workItems.find(item => item.id === id)
  if (!workItem) throw new Error(`Unknown WorkItem: ${id}`)
  const updated = reviewChange(workItem, type, data, createId)
  const validated = parseSnapshot({
    ...snapshot,
    workItems: snapshot.workItems.map(item => item.id === id ? updated : item),
  })
  const saved = validated.workItems.find(item => item.id === id)!
  const before = {
    ...(workItem.review ?? { review: null }),
    status: workItem.status,
    ...(workItem.needsHuman !== undefined ? { needsHuman: workItem.needsHuman } : {}),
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

// Allocate under the store lock. WorkItem and thread IDs share one namespace.
function nextThreadId(snapshot: Snapshot): string {
  const taken = new Set([...snapshot.threads, ...snapshot.workItems].map(record => record.id))
  let index = snapshot.threads.length + 1
  while (taken.has(`t${index}`)) index++
  return `t${index}`
}

/* Guidance has its own ID namespace and never participates in task relationships. */
function changeGuidance(snapshot: Snapshot, command: MutationCommand): Change {
  const records = snapshot.guidance ?? []
  const create = command.type === 'guidance-add'
  let id = command.id
  let previous: NonNullable<Snapshot['guidance']>[number] | undefined
  let updated: unknown
  if (create) {
    const data = requireData(command.data)
    if (Object.keys(data).some(key => !['text', 'scope', 'references', 'source'].includes(key))) {
      throw new Error('Unknown guidance field')
    }
    let index = records.length + 1
    while (records.some(item => item.id === `g${index}`)) index++
    id = `g${index}`
    updated = { ...data, id, status: 'active', reviewed: false }
  } else {
    previous = records.find(item => item.id === id)
    if (!previous) throw new Error(`Unknown guidance: ${id}`)
    if (previous.status !== 'active') throw new Error('Guidance is not active')
    if (command.type === 'guidance-update') {
      const data = requireData(command.data)
      if (
        !Object.keys(data).length
        || Object.keys(data).some(key =>
          !['text', 'scope', 'references', 'source', 'clear'].includes(key)
        )
      ) {
        throw new Error('Invalid guidance update fields')
      }
      const { clear, ...fields } = data
      if (
        clear !== undefined
        && (!Array.isArray(clear) || !clear.length || clear.some(key =>
          !['source', 'references'].includes(key) || key in fields
        ) || new Set(clear).size !== clear.length)
      ) {
        throw new Error('Invalid guidance clear fields')
      }
      const removed = new Set(Array.isArray(clear) ? clear : [])
      const merged = Object.fromEntries(
        Object.entries({ ...previous, ...fields }).filter(([key, value]) =>
          !removed.has(key) && (value !== null || !['source', 'references'].includes(key))
        ),
      )
      const normalized = guidanceSchema.parse(merged)
      updated = {
        ...normalized,
        reviewed: isDeepStrictEqual(previous, normalized) ? previous.reviewed : false,
      }
    } else {
      if (command.data !== undefined) throw new Error('Unexpected guidance data')
      if (command.type === 'guidance-review') {
        if (previous.reviewed) throw new Error('Guidance already reviewed')
        updated = { ...previous, reviewed: true }
      } else if (command.type === 'guidance-supersede' || command.type === 'guidance-dismiss') {
        updated = {
          ...previous,
          status: command.type === 'guidance-supersede' ? 'superseded' : 'dismissed',
        }
      } else throw new Error('Invalid guidance command')
    }
  }
  const validated = parseSnapshot({
    ...snapshot,
    guidance: create ? [...records, updated] : records.map(item => item.id === id ? updated : item),
  })
  const saved = validated.guidance!.find(item => item.id === id)!
  return {
    snapshot: validated,
    affectedId: id!,
    transition: { from: previous ? JSON.stringify(previous) : 'absent', to: JSON.stringify(saved) },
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
  if (type.startsWith('guidance-')) {
    const change = changeGuidance(snapshot, command)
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
  let data = type === 'thread-create' || type === 'thread-update' || type === 'work-item-create'
      || type === 'work-item-update' || type === 'review-set' || type === 'review-complete'
    ? requireData(command.data)
    : undefined
  if (type === 'thread-create') {
    const { parent, id, ...fields } = threadCreateSchema.parse(data)
    data = { ...fields, id: id ?? nextThreadId(snapshot), ...(parent === null ? {} : { parent }) }
  }
  const id = type === 'thread-create' || type === 'work-item-create' ? data?.id : command.id
  let change: Change
  if (type === 'return') {
    change = changeFocus(snapshot, type)
  } else {
    if (typeof id !== 'string') throw new Error('Command requires a string id')
    switch (type) {
      case 'thread-create':
      case 'thread-update':
      case 'work-item-create':
      case 'work-item-update':
        change = changeRecord(snapshot, type, requireData(data), id)
        break
      case 'review-set':
      case 'review-complete':
        change = changeReview(snapshot, type, id, requireData(data), deps.createId ?? randomUUID)
        break
      case 'focus':
        change = changeFocus(snapshot, type, id)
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
