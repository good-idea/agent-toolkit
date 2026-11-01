import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'

/** Pi resource loaders (including subagents) have separate pi.events buses.
 * Symbol.for survives separate jiti module evaluations in the same process.
 * Never put extension APIs, contexts, callbacks, or session objects in this registry.
 */
const REGISTRY_KEY = Symbol.for('agent-toolkit.session-tags.inheritance.v1')
const SIGNAL_KEY = Symbol.for(
  'agent-toolkit.session-tags.inheritance-signals.v1',
)

interface SessionState {
  owner: string
  tags?: string[]
  toolAvailable: boolean
}

interface ChildRelation {
  owner: string
  parentSessionId?: string
  tags?: string[]
}

interface Registry {
  sessions: Record<string, SessionState>
  children: Record<string, ChildRelation>
}

const shared = globalThis as typeof globalThis & {
  [REGISTRY_KEY]?: Registry
  [SIGNAL_KEY]?: EventEmitter
}

function registry(): Registry {
  shared[REGISTRY_KEY] ??= {
    sessions: Object.create(null) as Record<string, SessionState>,
    children: Object.create(null) as Record<string, ChildRelation>,
  }
  return shared[REGISTRY_KEY]
}

function signals(): EventEmitter {
  if (!shared[SIGNAL_KEY]) {
    shared[SIGNAL_KEY] = new EventEmitter()
    // One listener per live extension, not per child. Fan-out is intentional.
    shared[SIGNAL_KEY].setMaxListeners(0)
  }
  return shared[SIGNAL_KEY]
}

export interface InheritanceEventBus {
  on(channel: string, handler: (data: unknown) => void): () => void
}

export type InheritanceDiagnosticCode =
  | 'missing-parent-state'
  | 'missing-child-initialization'
  | 'session-tags-tool-unavailable'

export interface InheritanceDiagnostic {
  code: InheritanceDiagnosticCode
  sessionId: string
  parentSessionId?: string
  message: string
}

export interface InheritanceOptions {
  events: InheritanceEventBus
  getActiveTools(): string[]
  /** Synchronous owner-local transcript read, before capturing a new child's snapshot.
   * Undefined or failure invalidates published state. No context is stored in the registry.
   */
  refreshTags?(sessionId: string): readonly string[] | undefined
  diagnose(diagnostic: InheritanceDiagnostic): void
}

export interface InheritanceAdapter {
  /** Call for the starting session even when it has a saved snapshot, so disposal
   * can identify partially initialized children. Saved snapshots take precedence.
   * Undefined means no inheritance record (or the parent's state was missing).
   * The returned snapshot is detached from both parent and registry storage.
   */
  inheritedTags(sessionId: string): string[] | undefined
  /** Publish only AFTER initialization/persistence completes; call again after mutations.
   * Also transfers ownership on reload so an old runtime cannot remove new state.
   */
  publish(sessionId: string, tags: readonly string[]): void
  /** Forget unavailable/invalid metadata without dropping ownership observation or listeners. */
  invalidateSession(sessionId: string): void
  /** Session switch/shutdown: releases only state owned by this extension instance. */
  releaseSession(sessionId: string): void
  /** Runtime shutdown/reload: unsubscribes every listener and releases owned records. */
  dispose(): void
}

function childEvent(
  data: unknown,
): { sessionId: string; parentSessionId?: string } | undefined {
  if (!data || typeof data !== 'object') return undefined
  const value = data as Record<string, unknown>
  if (typeof value.sessionId !== 'string' || !value.sessionId) return undefined
  if (
    value.parentSessionId !== undefined
    && typeof value.parentSessionId !== 'string'
  ) {
    return undefined
  }
  return { sessionId: value.sessionId, parentSessionId: value.parentSessionId }
}

/** Narrow adapter for installed @gotgenes/pi-subagents lifecycle events.
 * session-created is synchronous and precedes bindExtensions/session_start.
 * bound follows ALL session_start handlers but carries no child API. A separate
 * process-local signal asks the owning child instance to read its own active tools
 * synchronously at that boundary; only the plain acknowledgement is shared.
 * This signal never enables tools or bypasses an agent's allowlist.
 */
export function createInheritanceAdapter(
  options: InheritanceOptions,
): InheritanceAdapter {
  const owner = randomUUID()
  const state = registry()
  const signal = signals()
  let disposed = false
  const observedSessions = new Set<string>()

  const releaseSession = (sessionId: string): void => {
    observedSessions.delete(sessionId)
    if (state.sessions[sessionId]?.owner === owner) {
      delete state.sessions[sessionId]
    }
    // Outgoing relations belong to this runtime, not to the child runtime.
    for (const [childId, relation] of Object.entries(state.children)) {
      if (relation.owner === owner && relation.parentSessionId === sessionId) {
        delete state.children[childId]
      }
    }
  }

  const invalidateSession = (sessionId: string): void => {
    if (state.sessions[sessionId]?.owner === owner) {
      // Retain the plain ownership tombstone so an older runtime cannot republish stale data.
      delete state.sessions[sessionId].tags
      state.sessions[sessionId].toolAvailable = false
    }
  }
  const refreshTools = (sessionId: string): void => {
    const session = state.sessions[sessionId]
    if (!disposed && session?.owner === owner) {
      try {
        session.toolAvailable = options
          .getActiveTools()
          .includes('session_tags')
      } catch {
        // A disposed SDK context must not leak raw errors or leave a stale acknowledgement.
        session.toolAvailable = false
      }
    }
  }
  const refreshTags = (sessionId: string): void => {
    if (disposed || !observedSessions.has(sessionId) || !options.refreshTags) {
      return
    }
    const session = state.sessions[sessionId]
    if (session && session.owner !== owner) return // Replacement runtime owns the read.
    try {
      const tags = options.refreshTags(sessionId)
      if (tags === undefined) invalidateSession(sessionId)
      else if (state.sessions[sessionId]?.owner === owner) {
        state.sessions[sessionId].tags = [...tags]
      } else {
        state.sessions[sessionId] = {
          owner,
          tags: [...tags],
          toolAvailable: false,
        }
      }
    } catch {
      // Invalid authoritative metadata or invalidated contexts cannot resurrect older tags.
      invalidateSession(sessionId)
    }
  }
  const releaseChild = (sessionId: string): void => {
    // disposed is published even if binding failed, so no session_shutdown ran.
    // Only the child's owner releases its state; siblings are untouched.
    if (!observedSessions.has(sessionId)) return
    releaseSession(sessionId)
    // Disposal is also a fallback for a child whose shutdown handler never ran.
    // Drop its API-bearing callbacks, not just the plain registry record.
    if (observedSessions.size === 0) dispose()
  }
  signal.on('refresh-tools', refreshTools)
  signal.on('refresh-tags', refreshTags)
  signal.on('release-child', releaseChild)

  const unsubscribe = [
    options.events.on('subagents:child:session-created', (data) => {
      if (disposed) return
      const event = childEvent(data)
      if (!event) return
      // EventEmitter dispatch is synchronous: owner refresh completes before snapshot capture.
      if (event.parentSessionId) {
        signal.emit('refresh-tags', event.parentSessionId)
      }
      const parentTags = event.parentSessionId
        ? state.sessions[event.parentSessionId]?.tags
        : undefined
      // Register BEFORE reporting diagnostics or returning: no awaits in this handler.
      state.children[event.sessionId] = {
        owner,
        parentSessionId: event.parentSessionId,
        tags: parentTags ? [...parentTags] : undefined,
      }
      if (!parentTags) {
        options.diagnose({
          code: 'missing-parent-state',
          ...event,
          message: 'Session tag inheritance failed: parent session state is unavailable.',
        })
      }
    }),
    options.events.on('subagents:child:bound', (data) => {
      if (disposed) return
      const event = childEvent(data)
      if (!event || state.children[event.sessionId]?.owner !== owner) return
      signal.emit('refresh-tools', event.sessionId)
      const child = state.sessions[event.sessionId]
      if (!child?.tags) {
        options.diagnose({
          code: 'missing-child-initialization',
          ...event,
          message:
            'Child session tags were not initialized; the tagging extension may be excluded or initialization failed.',
        })
      } else if (!child.toolAvailable) {
        options.diagnose({
          code: 'session-tags-tool-unavailable',
          ...event,
          message:
            'Child session_tags tool is unavailable; check the child agent tool allowlist. Tags were initialized, but the child cannot add tags.',
        })
      }
    }),
    options.events.on('subagents:child:disposed', (data) => {
      if (disposed) return
      const event = childEvent(data)
      if (!event || state.children[event.sessionId]?.owner !== owner) return
      signal.emit('release-child', event.sessionId)
      delete state.children[event.sessionId]
    }),
  ]

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (const off of unsubscribe) off()
    signal.off('refresh-tools', refreshTools)
    signal.off('refresh-tags', refreshTags)
    signal.off('release-child', releaseChild)
    observedSessions.clear()
    for (const [sessionId, session] of Object.entries(state.sessions)) {
      if (session.owner === owner) delete state.sessions[sessionId]
    }
    for (const [sessionId, relation] of Object.entries(state.children)) {
      if (relation.owner === owner) delete state.children[sessionId]
    }
  }

  return {
    inheritedTags(sessionId) {
      if (disposed) return undefined
      observedSessions.add(sessionId)
      const tags = state.children[sessionId]?.tags
      return tags ? [...tags] : undefined
    },
    publish(sessionId, tags) {
      if (disposed) return
      observedSessions.add(sessionId)
      state.sessions[sessionId] = {
        owner,
        tags: [...tags],
        toolAvailable: options.getActiveTools().includes('session_tags'),
      }
    },
    invalidateSession,
    releaseSession,
    dispose,
  }
}
