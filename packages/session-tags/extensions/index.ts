import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'
import {
  mergeTags,
  normalizeTags,
  readDefaultTags,
  readPersonalPermissions,
  SessionTagsConfigError,
} from '../src/config.js'
import { createInheritanceAdapter, type InheritanceAdapter } from '../src/inheritance.js'
import { consumeSquireHandoff, writeSquireHandoff } from '../src/squire.js'
import { createTagSnapshot, reconstructTagState, SESSION_TAGS_CUSTOM_TYPE } from '../src/state.js'

const parameters = Type.Object({
  action: Type.Union(
    ['inspect', 'add', 'remove', 'replace'].map((action) => Type.Literal(action)),
  ),
  tags: Type.Optional(
    Type.Array(Type.String(), {
      description: 'Whole opaque strings, not comma-separated values. Required for mutations.',
    }),
  ),
})
const outputSchema = Type.Object({
  sessionId: Type.String(),
  tags: Type.Array(Type.String()),
  changed: Type.Boolean(),
})

export default function sessionTags(pi: ExtensionAPI) {
  let active: ExtensionContext | undefined
  let activeId: string | undefined
  let generation = 0
  let adapter: InheritanceAdapter | undefined
  const cache = new Map<string, string[]>()
  let ready: Promise<void> = Promise.resolve()
  let queue: Promise<unknown> = Promise.resolve()

  // Only fixed/sanitized messages reach diagnostics; never stringify underlying IO errors.
  const warn = (message: string) => {
    try {
      if (active?.hasUI) {
        active.ui.notify(message, 'warning')
        return
      }
    } catch {
      // Shutdown can invalidate SDK UI accessors; use only the sanitized message below.
    }
    console.error(`[session-tags] ${message}`)
  }
  const ensureAdapter = () => (adapter ??= createInheritanceAdapter({
    events: pi.events,
    getActiveTools: () => pi.getActiveTools(),
    refreshTags: (id) => {
      if (!active || activeId !== id) return undefined
      return restore(active, id)
    },
    diagnose: (diagnostic) => warn(diagnostic.message),
  }))
  const guard = (
    ctx: ExtensionContext,
    id: string,
    epoch: number,
    signal?: AbortSignal,
  ) => {
    // Check the plain runtime identity before touching a possibly invalidated context.
    if (epoch !== generation || activeId !== id) {
      throw new Error('Session changed; tagging operation cancelled.')
    }
    if (signal?.aborted || ctx.signal?.aborted) {
      throw new Error('Session tagging operation aborted.')
    }
    if (ctx.sessionManager.getSessionId() !== id) {
      throw new Error('Session changed; tagging operation cancelled.')
    }
  }
  const persist = (id: string, tags: string[]) => {
    pi.appendEntry(SESSION_TAGS_CUSTOM_TYPE, createTagSnapshot(tags))
    cache.set(id, [...tags])
    adapter!.publish(id, tags)
  }
  const restore = (ctx: ExtensionContext, id: string): string[] | undefined => {
    const saved = reconstructTagState(ctx.sessionManager.getEntries())
    if (saved.status === 'invalid') {
      cache.delete(id)
      adapter?.invalidateSession(id)
      throw new Error(saved.error)
    }
    if (saved.status === 'saved') {
      cache.set(id, saved.tags)
      adapter!.publish(id, saved.tags)
      return saved.tags
    }
    cache.delete(id)
    adapter?.invalidateSession(id)
    return undefined
  }
  let unsubscribeLaunch: (() => void) | undefined
  const bindLaunch = () => {
    unsubscribeLaunch ??= pi.events.on('session:launch', (event) => {
      if (!active || !activeId) return
      try {
        const tags = restore(active, activeId)
        if (tags !== undefined) writeSquireHandoff(event, activeId, tags)
      } catch {
        warn('Session tag inheritance could not be prepared.')
      }
    })
  }
  bindLaunch()
  pi.on('session_start', async (_event, ctx) => {
    bindLaunch()
    const previousId = activeId
    if (previousId) adapter?.releaseSession(previousId)
    cache.clear()
    active = ctx
    const epoch = ++generation
    queue = Promise.resolve()
    const id = ctx.sessionManager.getSessionId()
    activeId = id
    const legacyInheritance = ensureAdapter().inheritedTags(id)
    let squireInheritance: string[] | undefined
    try {
      squireInheritance = consumeSquireHandoff(id)
    } catch {
      warn('Session tag inheritance could not be read.')
    }
    const inheritance = squireInheritance ?? legacyInheritance // Even saved children must be observed for cleanup.
    ready = (async () => {
      const saved = restore(ctx, id)
      if (saved !== undefined) return
      const defaults = await readDefaultTags({
        cwd: ctx.cwd,
        inheritedTags: inheritance,
      }).then(
        (tags) => ({ ok: true as const, tags }),
        (error: unknown) => ({
          ok: false as const,
          error: error instanceof SessionTagsConfigError
            ? error
            : new Error('Unable to read session tagging defaults.'),
        }),
      )
      guard(ctx, id, epoch)
      // Authoritative metadata wins even when configuration IO failed.
      // Preserve even [], and reject invalid latest metadata before defaults/errors.
      if (restore(ctx, id) !== undefined) return
      if (!defaults.ok) throw defaults.error
      persist(id, defaults.tags)
    })()
    // Pi continues after event errors; keep ready rejected so tools cannot claim success.
    try {
      await ready
    } catch (error) {
      warn(
        error instanceof SessionTagsConfigError
          ? error.message
          : 'Session tags could not be initialized; saved metadata may be invalid or the session changed.',
      )
    }
  })
  pi.on('session_tree', async (_event, ctx) => {
    const epoch = generation
    const id = ctx.sessionManager.getSessionId()
    await ready
    guard(ctx, id, epoch)
    const tags = restore(ctx, id)
    if (tags === undefined) throw new Error('Session tags are unavailable.')
  })
  pi.on('session_shutdown', async () => {
    unsubscribeLaunch?.()
    unsubscribeLaunch = undefined
    ++generation
    if (activeId) adapter?.releaseSession(activeId)
    adapter?.dispose()
    adapter = undefined
    active = undefined
    activeId = undefined
    cache.clear()
  })

  pi.registerTool({
    name: 'session_tags',
    label: 'Session tags',
    description:
      'Inspect or change whole-session tags. Mutations require user confirmation unless personal settings explicitly authorize additions. Removals and replacements always require confirmation.',
    parameters,
    outputSchema,
    executionMode: 'sequential',
    async execute(_callId, params, signal, _onUpdate, ctx) {
      const id = ctx.sessionManager.getSessionId()
      const epoch = generation
      const initialization = ready
      // Queue the entire read/permission/dialog/write sequence, also for nested CodeMode calls.
      const operation = queue.then(async () => {
        guard(ctx, id, epoch, signal)
        await initialization
        guard(ctx, id, epoch, signal)
        const current = restore(ctx, id) ?? cache.get(id)
        if (!current) throw new Error('Session tags are unavailable.')
        if (!['inspect', 'add', 'remove', 'replace'].includes(params.action)) {
          throw new Error('Invalid tagging action.')
        }
        if (
          params.action !== 'inspect'
          && (!Array.isArray(params.tags)
            || !params.tags.every((tag) => typeof tag === 'string'))
        ) {
          throw new Error('Tag mutations require an array of whole strings.')
        }
        let tags = [...current]
        if (params.action !== 'inspect') {
          const requested = normalizeTags(params.tags!)
          tags = params.action === 'add'
            ? mergeTags(current, requested)
            : params.action === 'remove'
            ? current.filter((tag) => !requested.includes(tag))
            : requested
          // Project settings and personal tags cannot authorize any action.
          const unattended = params.action === 'add'
            && (await readPersonalPermissions()).allowUnattendedAdditions
          guard(ctx, id, epoch, signal)
          if (!unattended) {
            if (!ctx.hasUI) {
              throw new Error(
                'Session tag changes require confirmation, but no UI is available.',
              )
            }
            const approved = await ctx.ui.confirm(
              'Change session tags?',
              JSON.stringify({
                action: params.action,
                before: current,
                after: tags,
              }),
              { signal: signal ?? ctx.signal },
            )
            guard(ctx, id, epoch, signal)
            if (approved !== true) {
              throw new Error('Session tag change was not approved.')
            }
          }
          guard(ctx, id, epoch, signal)
          // A separate extension may append while a dialog is open; never overwrite it.
          const latest = restore(ctx, id)
          if (
            latest === undefined
            || JSON.stringify(latest) !== JSON.stringify(current)
          ) {
            throw new Error(
              'Session tags changed during approval; retry the operation.',
            )
          }
          persist(id, tags)
        }
        const data = {
          sessionId: id,
          tags: [...tags],
          changed: JSON.stringify(tags) !== JSON.stringify(current),
        }
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(data) }],
          details: data,
          structuredContent: data,
        }
      })
      queue = operation.catch(() => undefined)
      return operation
    },
  })
}
