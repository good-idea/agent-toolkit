import { describe, expect, it } from 'vitest'
import { applyCommand } from '../commands.js'
import type { Snapshot } from '../model.js'
import { statusReport } from '../report.js'

const base: Snapshot = {
  version: 1,
  focus: null,
  returnTo: [],
  threads: [{ id: 'T', title: 'Thread', status: 'active' }],
  patches: [{ id: 'P', title: 'Patch', thread: 'T', status: 'agent-reviewed', next: 'Old' }],
}
const handoffId = '123e4567-e89b-42d3-a456-426614174000'
const revision = 'a'.repeat(40)
const open = {
  state: 'open',
  worktree: '/repo',
  branch: ' main ',
  revision,
  window: 'review',
  tuicrPath: '/review.json',
  checks: 'ok',
  next: ' wait ',
}

/*
 * Construct a real validated open handoff with a predictable identifier.
 */
function opened(snapshot: Snapshot = base): Snapshot {
  return applyCommand(snapshot, { type: 'review-set', id: 'P', data: open }, {
    createId: () => handoffId,
  }).snapshot
}

describe('mutation commands', () => {
  it('does not mutate input and records normalized updates and removals', () => {
    const result = applyCommand(base, {
      type: 'patch-update',
      id: 'P',
      data: { title: ' New ', next: null },
    })
    expect(base.patches[0].next).toBe('Old')
    expect(result.snapshot.patches[0]).toMatchObject({ title: 'New' })
    expect(result.snapshot.patches[0]).not.toHaveProperty('next')
    expect(result.event.transition).toEqual({
      from: '{"title":"Patch","next":"Old"}',
      to: '{"title":"New","next":null}',
    })
  })

  it('records normalized review and rejects stale results without changing input', () => {
    const result = applyCommand(base, { type: 'review-set', id: 'P', data: open }, {
      createId: () => handoffId,
    })
    expect(JSON.parse(result.event.transition!.to)).toMatchObject({
      branch: 'main',
      next: 'wait',
      handoffId,
    })
    expect(() =>
      applyCommand(result.snapshot, {
        type: 'review-complete',
        id: 'P',
        data: {
          handoffId: 'stale',
          revision,
          tuicrPath: '/review.json',
          outcome: 'approved',
          next: 'done',
        },
      })
    ).toThrow('Stale or mismatched')
    expect(result.snapshot.patches[0].status).toBe('agent-reviewed')
  })

  it.each(
    [['agent-reviewed', 'ready'], ['human-review', 'ready'], ['needs-review', 'needs-review'], [
      'blocked',
      'blocked',
    ], [
      'parked',
      'parked',
    ]] as const,
  )(
    'changes requested moves %s to %s',
    (status, expected) => {
      const snapshot: Snapshot = { ...base, patches: [{ ...base.patches[0], status }] }
      const result = applyCommand(opened(snapshot), {
        type: 'review-complete',
        id: 'P',
        data: {
          handoffId,
          revision,
          tuicrPath: '/review.json',
          outcome: 'changes-requested',
          next: ' fix ',
        },
      })
      expect(result.snapshot.patches[0].status).toBe(expected)
      expect(JSON.parse(result.event.transition!.to)).toMatchObject({
        state: 'completed',
        outcome: 'changes-requested',
        next: 'fix',
      })
    },
  )

  it('shows human feedback as actionable remediation, not an outstanding human request', () => {
    const initial: Snapshot = {
      ...base,
      batch: { approved: ['P'] },
      patches: [{ ...base.patches[0], status: 'human-review' }],
    }
    const awaiting = opened(initial)
    expect(statusReport(awaiting, 'attention').patches.map(patch => patch.id)).toEqual(['P'])
    const result = applyCommand(awaiting, {
      type: 'review-complete',
      id: 'P',
      data: {
        handoffId,
        revision,
        tuicrPath: '/review.json',
        outcome: 'changes-requested',
        next: ' Fix ',
      },
    })
    expect(statusReport(result.snapshot, 'attention').patches).toEqual([])
    expect(statusReport(result.snapshot, 'actionable').patches.map(patch => patch.id)).toEqual([
      'P',
    ])
    expect(JSON.parse(result.event.transition!.from)).toMatchObject({
      state: 'open',
      status: 'human-review',
      branch: 'main',
    })
    expect(JSON.parse(result.event.transition!.to)).toMatchObject({
      state: 'completed',
      status: 'ready',
      outcome: 'changes-requested',
      next: 'Fix',
    })
  })

  it('makes authorized remediation actionable but keeps its dependents waiting', () => {
    const initial: Snapshot = {
      ...base,
      batch: { approved: ['P', 'Q'] },
      patches: [...base.patches, {
        id: 'Q',
        title: 'Dependent',
        thread: 'T',
        status: 'ready',
        dependsOn: ['P'],
      }],
    }
    expect(statusReport(initial, 'actionable').patches.map(patch => patch.id)).toEqual(['Q'])
    const result = applyCommand(opened(initial), {
      type: 'review-complete',
      id: 'P',
      data: {
        handoffId,
        revision,
        tuicrPath: '/review.json',
        outcome: 'changes-requested',
        next: 'Fix',
      },
    })
    expect(statusReport(result.snapshot, 'actionable').patches.map(patch => patch.id)).toEqual([
      'P',
    ])
    expect(result.snapshot.patches[0].status).toBe('ready')
  })

  it('invalidates prior approval on a new handoff and rejects manually restoring it', () => {
    const approval = applyCommand(opened(), {
      type: 'review-complete',
      id: 'P',
      data: { handoffId, revision, tuicrPath: '/review.json', outcome: 'approved', next: 'Done' },
    })
    const approved = approval.snapshot
    expect(approved.patches[0].status).toBe('approved')
    expect(JSON.parse(approval.event.transition!.from)).toMatchObject({
      state: 'open',
      status: 'agent-reviewed',
    })
    expect(JSON.parse(approval.event.transition!.to)).toMatchObject({
      state: 'completed',
      status: 'approved',
      outcome: 'approved',
    })
    const blocked = applyCommand(approved, {
      type: 'review-set',
      id: 'P',
      data: {
        state: 'blocked',
        worktree: '/repo',
        branch: 'main',
        checks: 'pending',
        next: 'Ask',
        reason: 'Permission',
      },
    }).snapshot
    expect(blocked.patches[0].status).toBe('needs-review')
    expect(() =>
      applyCommand(blocked, { type: 'patch-update', id: 'P', data: { status: 'approved' } })
    )
      .toThrow(/approved status requires/)
    const nextId = '123e4567-e89b-42d3-a456-426614174001'
    const reopened = applyCommand(approved, { type: 'review-set', id: 'P', data: open }, {
      createId: () => nextId,
    })
    expect(reopened.snapshot.patches[0].status).toBe('needs-review')
    expect(JSON.parse(reopened.event.transition!.from)).toMatchObject({
      outcome: 'approved',
      handoffId,
      status: 'approved',
    })
    expect(JSON.parse(reopened.event.transition!.to)).toMatchObject({
      state: 'open',
      status: 'needs-review',
      branch: 'main',
    })
    expect(() =>
      applyCommand(reopened.snapshot, {
        type: 'patch-update',
        id: 'P',
        data: { status: 'approved' },
      })
    ).toThrow(/approved status requires/)
    expect(() =>
      applyCommand(reopened.snapshot, {
        type: 'review-complete',
        id: 'P',
        data: { handoffId, revision, tuicrPath: '/review.json', outcome: 'approved', next: 'Done' },
      })
    ).toThrow('Stale or mismatched')
    const changes = applyCommand(reopened.snapshot, {
      type: 'review-complete',
      id: 'P',
      data: {
        handoffId: nextId,
        revision,
        tuicrPath: '/review.json',
        outcome: 'changes-requested',
        next: 'Fix',
      },
    })
    expect(changes.snapshot.patches[0].status).toBe('needs-review')
    expect(() =>
      applyCommand(changes.snapshot, {
        type: 'patch-update',
        id: 'P',
        data: { status: 'approved' },
      })
    ).toThrow(/approved status requires/)
  })

  it('cannot reuse an earlier approval after restarting work, but a fresh matched review can approve', () => {
    const approved = applyCommand(opened(), {
      type: 'review-complete',
      id: 'P',
      data: { handoffId, revision, tuicrPath: '/review.json', outcome: 'approved', next: 'Done' },
    }).snapshot
    const implementing =
      applyCommand(approved, { type: 'patch-update', id: 'P', data: { status: 'implementing' } })
        .snapshot
    expect(implementing.patches[0].review).toMatchObject({
      state: 'superseded',
      previous: { state: 'completed', outcome: 'approved', handoffId, revision },
    })
    expect(() =>
      applyCommand(implementing, { type: 'patch-update', id: 'P', data: { status: 'approved' } })
    ).toThrow(/matched review-complete/)
    expect(implementing.patches[0].status).toBe('implementing')
    const nextId = '123e4567-e89b-42d3-a456-426614174001'
    const newReview = applyCommand(implementing, { type: 'review-set', id: 'P', data: open }, {
      createId: () => nextId,
    }).snapshot
    const reapproved = applyCommand(newReview, {
      type: 'review-complete',
      id: 'P',
      data: {
        handoffId: nextId,
        revision,
        tuicrPath: '/review.json',
        outcome: 'approved',
        next: 'Done',
      },
    })
    expect(reapproved.snapshot.patches[0].status).toBe('approved')
    const legacy =
      applyCommand(base, { type: 'patch-update', id: 'P', data: { status: 'approved' } }).snapshot
    expect(legacy.patches[0].status).toBe('approved')
    const openedLegacy = applyCommand(legacy, { type: 'review-set', id: 'P', data: open }, {
      createId: () => nextId,
    })
    expect(JSON.parse(openedLegacy.event.transition!.from)).toEqual({
      review: null,
      status: 'approved',
    })
    expect(JSON.parse(openedLegacy.event.transition!.to)).toMatchObject({
      state: 'open',
      status: 'needs-review',
    })
  })

  it.each(['implementing', 'ready'] as const)(
    'supersedes an open handoff when restarting to %s',
    status => {
      const before: Snapshot = {
        ...base,
        batch: { approved: ['P'] },
        patches: [{ ...base.patches[0], status: 'human-review' }],
      }
      const old = opened(before)
      const restarted = applyCommand(old, {
        type: 'patch-update',
        id: 'P',
        data: { status, title: ' Revised ' },
      })
      expect(restarted.snapshot.patches[0]).toMatchObject({
        status,
        title: 'Revised',
        review: {
          state: 'superseded',
          previous: { state: 'open', handoffId, revision },
          next: 'Record a fresh review',
        },
      })
      expect(JSON.parse(restarted.event.transition!.from)).toMatchObject({
        status: 'human-review',
        title: 'Patch',
        review: { state: 'open', branch: 'main' },
      })
      expect(JSON.parse(restarted.event.transition!.to)).toMatchObject({
        status,
        title: 'Revised',
        review: { state: 'superseded', previous: { handoffId, revision } },
      })
      expect(() =>
        applyCommand(restarted.snapshot, {
          type: 'review-complete',
          id: 'P',
          data: {
            handoffId,
            revision,
            tuicrPath: '/review.json',
            outcome: 'approved',
            next: 'Done',
          },
        })
      ).toThrow('Stale or mismatched')
      expect(statusReport(restarted.snapshot, 'attention').patches).toEqual([])
      expect(statusReport(restarted.snapshot, 'actionable').patches.map(patch => patch.id)).toEqual(
        status === 'ready' ? ['P'] : [],
      )
      expect(old.patches[0].review?.state).toBe('open')
    },
  )

  it('does not release a dependent or repeat old remediation after a restart; fresh approval releases it', () => {
    const initial: Snapshot = {
      ...base,
      batch: { approved: ['P', 'Q'] },
      patches: [...base.patches, {
        id: 'Q',
        title: 'Dependent',
        thread: 'T',
        status: 'ready',
        dependsOn: ['P'],
      }],
    }
    const result = applyCommand(opened(initial), {
      type: 'review-complete',
      id: 'P',
      data: {
        handoffId,
        revision,
        tuicrPath: '/review.json',
        outcome: 'changes-requested',
        next: 'Fix',
      },
    }).snapshot
    expect(statusReport(result, 'actionable').patches.map(patch => patch.id)).toEqual(['P'])
    const working =
      applyCommand(result, { type: 'patch-update', id: 'P', data: { status: 'implementing' } })
        .snapshot
    const reviewed =
      applyCommand(working, { type: 'patch-update', id: 'P', data: { status: 'agent-reviewed' } })
        .snapshot
    expect(reviewed.patches[0].review).toMatchObject({
      state: 'superseded',
      previous: { outcome: 'changes-requested' },
    })
    expect(statusReport(reviewed, 'actionable').patches).toEqual([])
    const freshId = '123e4567-e89b-42d3-a456-426614174001'
    const fresh = applyCommand(reviewed, { type: 'review-set', id: 'P', data: open }, {
      createId: () => freshId,
    }).snapshot
    const approved = applyCommand(fresh, {
      type: 'review-complete',
      id: 'P',
      data: {
        handoffId: freshId,
        revision,
        tuicrPath: '/review.json',
        outcome: 'approved',
        next: 'Done',
      },
    }).snapshot
    expect(statusReport(approved, 'actionable').patches.map(patch => patch.id)).toEqual(['Q'])
  })

  it.each(['ready', 'parked', 'blocked'] as const)(
    'supersedes approval when leaving approved for %s without changing the requested status',
    status => {
      const approved = applyCommand(opened(), {
        type: 'review-complete',
        id: 'P',
        data: { handoffId, revision, tuicrPath: '/review.json', outcome: 'approved', next: 'Done' },
      }).snapshot
      const changed = applyCommand(approved, { type: 'patch-update', id: 'P', data: { status } })
      expect(changed.snapshot.patches[0]).toMatchObject({
        status,
        review: { state: 'superseded', previous: { outcome: 'approved', handoffId } },
      })
      expect(JSON.parse(changed.event.transition!.from)).toMatchObject({
        status: 'approved',
        review: { state: 'completed', outcome: 'approved' },
      })
      expect(JSON.parse(changed.event.transition!.to)).toMatchObject({
        status,
        review: { state: 'superseded' },
      })
    },
  )

  it('keeps dependents blocked when approved work is restarted and agent-reviewed', () => {
    const initial: Snapshot = {
      ...base,
      batch: { approved: ['Q'] },
      patches: [...base.patches, {
        id: 'Q',
        title: 'Dependent',
        thread: 'T',
        status: 'ready',
        dependsOn: ['P'],
      }],
    }
    const approved = applyCommand(opened(initial), {
      type: 'review-complete',
      id: 'P',
      data: { handoffId, revision, tuicrPath: '/review.json', outcome: 'approved', next: 'Done' },
    }).snapshot
    expect(statusReport(approved, 'actionable').patches.map(patch => patch.id)).toEqual(['Q'])
    const working =
      applyCommand(approved, { type: 'patch-update', id: 'P', data: { status: 'implementing' } })
        .snapshot
    const reviewed =
      applyCommand(working, { type: 'patch-update', id: 'P', data: { status: 'agent-reviewed' } })
        .snapshot
    expect(statusReport(reviewed, 'actionable').patches).toEqual([])
    expect(reviewed.patches[0].review).toMatchObject({
      state: 'superseded',
      previous: { outcome: 'approved' },
    })
  })

  it('validates inputs and navigation without corrupting the original', () => {
    expect(() => applyCommand(base, { type: 'patch-update', id: 'P', data: { unknown: 1 } }))
      .toThrow('Unknown field')
    expect(() => applyCommand(base, { type: 'patch-update', id: 'P', data: null as never }))
      .toThrow('Expected a JSON object')
    expect(() => applyCommand(base, { type: 'focus', id: 'missing' })).toThrow('Unknown thread')
    const focused = applyCommand(base, { type: 'focus', id: 'T' })
    expect(focused.snapshot.focus).toBe('T')
    expect(base.focus).toBeNull()
    const authorized = applyCommand(focused.snapshot, { type: 'batch-authorize', id: 'P' })
    expect(authorized.snapshot.batch?.approved).toEqual(['P'])
    expect(
      applyCommand(authorized.snapshot, { type: 'batch-clear', id: 'P' }).snapshot.batch?.approved,
    ).toEqual([])
  })
})
