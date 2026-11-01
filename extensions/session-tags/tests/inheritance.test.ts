import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createInheritanceAdapter,
  type InheritanceAdapter,
  type InheritanceDiagnostic,
} from '../inheritance.js'

// Same synchronous dispatch boundary as Pi's EventBus, whose async safe wrapper
// invokes a handler synchronously before its first await. Each runtime gets a bus.
function eventBus() {
  const emitter = new EventEmitter()
  return {
    on(channel: string, handler: (data: unknown) => void) {
      emitter.on(channel, handler)
      return () => emitter.off(channel, handler)
    },
    emit(channel: string, data: unknown) {
      emitter.emit(channel, data)
    },
  }
}

const adapters: InheritanceAdapter[] = []
afterEach(() => {
  for (const adapter of adapters.splice(0)) adapter.dispose()
})

function runtime(
  bus = eventBus(),
  refreshTags?: (sessionId: string) => readonly string[] | undefined,
) {
  const diagnostics: InheritanceDiagnostic[] = []
  let activeTools = ['session_tags']
  const adapter = createInheritanceAdapter({
    events: bus,
    refreshTags,
    getActiveTools: () => [...activeTools],
    diagnose: (diagnostic) => diagnostics.push(diagnostic),
  })
  adapters.push(adapter)
  return {
    bus,
    adapter,
    diagnostics,
    setTools: (tools: string[]) => {
      activeTools = tools
    },
  }
}

function created(
  bus: ReturnType<typeof eventBus>,
  sessionId: string,
  parentSessionId?: string,
) {
  bus.emit('subagents:child:session-created', { sessionId, parentSessionId })
}
function bound(
  bus: ReturnType<typeof eventBus>,
  sessionId: string,
  parentSessionId?: string,
) {
  bus.emit('subagents:child:bound', { sessionId, parentSessionId })
}

describe('session tag inheritance across independent extension buses', () => {
  it('shares plain snapshots across independently evaluated module instances', async () => {
    const parent = runtime()
    parent.adapter.publish('parent', ['cross-module'])
    created(parent.bus, 'child', 'parent')
    vi.resetModules()
    const separateModule = await import('../inheritance.js')
    expect(separateModule.createInheritanceAdapter).not.toBe(
      createInheritanceAdapter,
    )
    const diagnostics: InheritanceDiagnostic[] = []
    const child = separateModule.createInheritanceAdapter({
      events: eventBus(),
      getActiveTools: () => [],
      diagnose: (diagnostic) => diagnostics.push(diagnostic),
    })
    adapters.push(child)
    expect(child.inheritedTags('child')).toEqual(['cross-module'])
    child.publish('child', ['cross-module', 'child'])
    bound(parent.bus, 'child', 'parent')
    expect(parent.diagnostics).toMatchObject([
      { code: 'session-tags-tool-unavailable', sessionId: 'child' },
    ])
    child.dispose()
    created(parent.bus, 'probe', 'child')
    expect(parent.diagnostics.at(-1)).toMatchObject({
      code: 'missing-parent-state',
      sessionId: 'probe',
    })
  })

  it('registers synchronously and publishes merged child tags for grandchildren before any turn', () => {
    const parent = runtime()
    const child = runtime()
    const grandchild = runtime()
    parent.adapter.publish('parent', ['project', 'manually-added'])
    created(parent.bus, 'child', 'parent')
    // The actual child initializer merges defaults then calls publish. No bus is shared.
    expect(child.adapter.inheritedTags('child')).toEqual([
      'project',
      'manually-added',
    ])
    child.adapter.publish('child', [
      'project',
      'manually-added',
      'worktree-default',
    ])
    bound(parent.bus, 'child', 'parent')
    created(child.bus, 'grandchild', 'child')
    expect(grandchild.adapter.inheritedTags('grandchild')).toEqual([
      'project',
      'manually-added',
      'worktree-default',
    ])
    grandchild.adapter.publish('grandchild', [
      'project',
      'manually-added',
      'worktree-default',
    ])
    bound(child.bus, 'grandchild', 'child')
    expect(parent.diagnostics).toEqual([])
    expect(child.diagnostics).toEqual([])
  })

  it('isolates concurrently created siblings and freezes parent tags at creation', async () => {
    const parent = runtime()
    const left = runtime()
    const right = runtime()
    const source = ['initial']
    parent.adapter.publish('parent', source)
    source.push('external-mutation')
    created(parent.bus, 'left', 'parent')
    created(parent.bus, 'right', 'parent')
    parent.adapter.publish('parent', ['later'])
    const detached = left.adapter.inheritedTags('left')!
    detached.push('unpublished')
    await Promise.all([
      Promise.resolve().then(() => left.adapter.publish('left', ['initial', 'left-only'])),
      Promise.resolve().then(() => right.adapter.publish('right', ['initial', 'right-only'])),
    ])
    expect(left.adapter.inheritedTags('left')).toEqual(['initial'])
    expect(right.adapter.inheritedTags('right')).toEqual(['initial'])
    created(left.bus, 'left-descendant', 'left')
    created(right.bus, 'right-descendant', 'right')
    created(parent.bus, 'new-sibling', 'parent')
    expect(left.adapter.inheritedTags('left-descendant')).toEqual([
      'initial',
      'left-only',
    ])
    expect(right.adapter.inheritedTags('right-descendant')).toEqual([
      'initial',
      'right-only',
    ])
    expect(left.adapter.inheritedTags('new-sibling')).toEqual(['later'])
  })

  it('keeps intentionally empty inheritance distinct from no relation', () => {
    const parent = runtime()
    const child = runtime()
    parent.adapter.publish('empty-parent', [])
    created(parent.bus, 'empty-child', 'empty-parent')
    expect(child.adapter.inheritedTags('empty-child')).toEqual([])
    expect(child.adapter.inheritedTags('unrelated')).toBeUndefined()
  })

  it('diagnoses absent parent state without inventing a snapshot', () => {
    const parent = runtime()
    const child = runtime()
    created(parent.bus, 'child', 'unknown-parent')
    created(parent.bus, 'no-parent-id')
    expect(child.adapter.inheritedTags('child')).toBeUndefined()
    expect(parent.diagnostics.map(({ code }) => code)).toEqual([
      'missing-parent-state',
      'missing-parent-state',
    ])
    expect(parent.diagnostics[0]).toMatchObject({
      sessionId: 'child',
      parentSessionId: 'unknown-parent',
    })
  })

  it('detects missing child extension or failed initialization at bound', () => {
    const parent = runtime()
    parent.adapter.publish('parent', ['project'])
    created(parent.bus, 'excluded-child', 'parent')
    bound(parent.bus, 'excluded-child', 'parent')
    expect(parent.diagnostics).toMatchObject([
      { code: 'missing-child-initialization', sessionId: 'excluded-child' },
    ])
  })

  it('refreshes tool availability after later startup handlers filter tools, without enabling them', () => {
    const parent = runtime()
    const child = runtime()
    parent.adapter.publish('parent', ['project'])
    created(parent.bus, 'child', 'parent')
    child.adapter.publish('child', ['project'])
    // A later session_start handler changes the final allowlist.
    child.setTools(['read'])
    bound(parent.bus, 'child', 'parent')
    expect(parent.diagnostics).toMatchObject([
      { code: 'session-tags-tool-unavailable', sessionId: 'child' },
    ])
    // Refresh did not set active tools: a second boundary still reports unavailable.
    bound(parent.bus, 'child', 'parent')
    expect(parent.diagnostics).toHaveLength(2)
  })

  it('does not falsely diagnose tools activated after the tagging startup handler', () => {
    const parent = runtime()
    const child = runtime()
    parent.adapter.publish('parent', ['project'])
    created(parent.bus, 'child', 'parent')
    child.setTools([])
    child.adapter.publish('child', ['project'])
    child.setTools(['session_tags'])
    bound(parent.bus, 'child', 'parent')
    expect(parent.diagnostics).toEqual([])
  })

  it('releases disposed child state and relations even if child shutdown was missed', () => {
    const parent = runtime()
    const child = runtime()
    const sibling = runtime()
    parent.adapter.publish('parent', ['project'])
    created(parent.bus, 'child', 'parent')
    created(parent.bus, 'sibling', 'parent')
    child.adapter.publish('child', ['child-tag'])
    sibling.adapter.publish('sibling', ['sibling-tag'])
    parent.bus.emit('subagents:child:disposed', { sessionId: 'child' })
    expect(child.adapter.inheritedTags('child')).toBeUndefined()
    created(parent.bus, 'orphan', 'child')
    expect(parent.diagnostics).toMatchObject([
      { code: 'missing-parent-state', sessionId: 'orphan' },
    ])
    created(sibling.bus, 'sibling-descendant', 'sibling')
    expect(sibling.adapter.inheritedTags('sibling-descendant')).toEqual([
      'sibling-tag',
    ])
    created(parent.bus, 'parent-descendant', 'parent')
    expect(parent.adapter.inheritedTags('parent-descendant')).toEqual([
      'project',
    ])
  })

  it('disposes an initializing child even when it never published or received shutdown', () => {
    const parent = runtime()
    const child = runtime()
    parent.adapter.publish('parent', ['project'])
    created(parent.bus, 'failed-child', 'parent')
    expect(child.adapter.inheritedTags('failed-child')).toEqual(['project'])
    // bindExtensions throws after this child's startup began. No publish/ack exists.
    parent.bus.emit('subagents:child:disposed', { sessionId: 'failed-child' })
    child.adapter.publish('failed-child', ['too-late'])
    created(parent.bus, 'probe', 'failed-child')
    expect(parent.diagnostics).toMatchObject([
      { code: 'missing-parent-state', sessionId: 'probe' },
    ])
    expect(child.adapter.inheritedTags('failed-child')).toBeUndefined()
  })

  it('cleans pending relations and ignores lifecycle events after runtime disposal', () => {
    const parent = runtime()
    const child = runtime()
    parent.adapter.publish('parent', ['project'])
    created(parent.bus, 'binding-failed', 'parent')
    parent.bus.emit('subagents:child:disposed', { sessionId: 'binding-failed' })
    expect(child.adapter.inheritedTags('binding-failed')).toBeUndefined()
    created(parent.bus, 'pending-child', 'parent')
    parent.adapter.dispose()
    expect(child.adapter.inheritedTags('pending-child')).toBeUndefined()
    created(parent.bus, 'after-dispose', 'parent')
    expect(child.adapter.inheritedTags('after-dispose')).toBeUndefined()
    parent.adapter.publish('parent', ['resurrected'])
    created(child.bus, 'probe', 'parent')
    expect(child.diagnostics).toMatchObject([
      { code: 'missing-parent-state', sessionId: 'probe' },
    ])
  })

  it('old reload cleanup cannot delete state or callbacks owned by a replacement runtime', () => {
    const parent = runtime()
    const oldChild = runtime()
    parent.adapter.publish('parent', ['project'])
    created(parent.bus, 'child', 'parent')
    oldChild.adapter.publish('child', ['old'])
    const replacement = runtime()
    replacement.adapter.publish('child', ['new'])
    oldChild.adapter.releaseSession('child')
    oldChild.adapter.dispose()
    replacement.setTools([])
    bound(parent.bus, 'child', 'parent')
    expect(parent.diagnostics).toMatchObject([
      { code: 'session-tags-tool-unavailable' },
    ])
    created(replacement.bus, 'descendant', 'child')
    expect(replacement.adapter.inheritedTags('descendant')).toEqual(['new'])
    replacement.adapter.releaseSession('child')
    created(parent.bus, 'probe', 'child')
    expect(parent.diagnostics.at(-1)).toMatchObject({
      code: 'missing-parent-state',
      sessionId: 'probe',
    })
  })

  it('keeps invalidated metadata owned by a replacement runtime so an older owner cannot resurrect it', () => {
    const launcher = runtime()
    const oldParent = runtime(eventBus(), () => ['stale-old-runtime'])
    oldParent.adapter.inheritedTags('parent')
    oldParent.adapter.publish('parent', ['old'])
    let valid = true
    const replacement = runtime(eventBus(), () => {
      if (!valid) {
        throw new Error('secret-canary: invalidated context or metadata')
      }
      return ['replacement']
    })
    replacement.adapter.inheritedTags('parent')
    replacement.adapter.publish('parent', ['replacement'])
    created(launcher.bus, 'first-child', 'parent')
    expect(launcher.adapter.inheritedTags('first-child')).toEqual([
      'replacement',
    ])
    valid = false
    created(launcher.bus, 'invalid-child', 'parent')
    expect(launcher.adapter.inheritedTags('invalid-child')).toBeUndefined()
    created(launcher.bus, 'still-invalid-child', 'parent')
    expect(
      launcher.adapter.inheritedTags('still-invalid-child'),
    ).toBeUndefined()
    expect(launcher.diagnostics).toMatchObject([
      { code: 'missing-parent-state', sessionId: 'invalid-child' },
      { code: 'missing-parent-state', sessionId: 'still-invalid-child' },
    ])
    expect(JSON.stringify(launcher.diagnostics)).not.toContain('secret-canary')
    oldParent.adapter.dispose()
    valid = true
    created(launcher.bus, 'repaired-child', 'parent')
    expect(launcher.adapter.inheritedTags('repaired-child')).toEqual([
      'replacement',
    ])
    replacement.adapter.dispose()
    created(launcher.bus, 'disposed-child', 'parent')
    expect(launcher.adapter.inheritedTags('disposed-child')).toBeUndefined()
  })
  it('reads metadata only at creation and actual tools only at bound, sanitizing failed context reads', () => {
    const parent = runtime(eventBus(), () => ['parent-from-transcript'])
    const child = runtime(eventBus(), () => {
      throw new Error('secret-canary')
    })
    parent.adapter.publish('parent', ['old'])
    created(parent.bus, 'child', 'parent')
    expect(child.adapter.inheritedTags('child')).toEqual([
      'parent-from-transcript',
    ])
    child.adapter.publish('child', ['initialized-child'])
    child.setTools(['session_tags'])
    bound(parent.bus, 'child', 'parent')
    expect(parent.diagnostics).toEqual([]) // Bound must not run the child's failing metadata reader.
    created(child.bus, 'grandchild', 'child')
    expect(parent.adapter.inheritedTags('grandchild')).toBeUndefined()
    expect(child.diagnostics).toMatchObject([
      { code: 'missing-parent-state', sessionId: 'grandchild' },
    ])
    expect(JSON.stringify(child.diagnostics)).not.toContain('secret-canary')
  })
  it('ignores malformed or unrelated lifecycle payloads', () => {
    const parent = runtime()
    for (
      const payload of [
        null,
        {},
        { sessionId: 4 },
        { sessionId: 'child', parentSessionId: 4 },
      ]
    ) {
      parent.bus.emit('subagents:child:session-created', payload)
      parent.bus.emit('subagents:child:bound', payload)
      parent.bus.emit('subagents:child:disposed', payload)
    }
    expect(parent.diagnostics).toEqual([])
  })
})
