import { describe, expect, it } from 'vitest'
import { applyCommand } from '../src/commands.js'
import type { Snapshot } from '../src/model.js'
import { statusReport } from '../src/report.js'

const base: Snapshot = {
  version: 2,
  focus: null,
  returnTo: [],
  threads: [{ id: 'T', title: 'Thread', status: 'active' }],
  workItems: [{ id: 'P', title: 'WorkItem', thread: 'T', status: 'ready' }],
}
const handoffId = '123e4567-e89b-42d3-a456-426614174000'
const revision = `${'b'.repeat(40)}..${'a'.repeat(40)}`
const lumiere = { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' }
const open = {
  state: 'open',
  worktree: '/repo',
  branch: ' main ',
  revision,
  window: 'review',
  lumiere,
  checks: 'ok',
  next: ' wait ',
}

function opened(snapshot: Snapshot = base): Snapshot {
  return applyCommand(snapshot, { type: 'review-set', id: 'P', data: open }, {
    createId: () => handoffId,
  }).snapshot
}

function complete(snapshot: Snapshot, outcome: string) {
  return applyCommand(snapshot, {
    type: 'review-complete',
    id: 'P',
    data: { handoffId, revision, lumiere, outcome, next: 'Next' },
  })
}

describe('mutation commands', () => {
  it('normalizes changes, records removals and leaves the input untouched', () => {
    const result = applyCommand(base, {
      type: 'work-item-update',
      id: 'P',
      data: { title: ' New ', next: null },
    })
    expect(result.snapshot.workItems[0].title).toBe('New')
    expect(base.workItems[0].title).toBe('WorkItem')
    expect(result.event.transition).toEqual({
      from: '{"title":"WorkItem","next":null}',
      to: '{"title":"New","next":null}',
    })
  })

  it('opens a handoff in waiting and checks the identity of its completion', () => {
    const snapshot = opened()
    expect(snapshot.workItems[0]).toMatchObject({
      status: 'waiting',
      review: { state: 'open', handoffId, branch: 'main' },
    })
    expect(() =>
      applyCommand(snapshot, {
        type: 'review-complete',
        id: 'P',
        data: {
          handoffId: 'stale',
          revision,
          lumiere,
          outcome: 'approved',
          next: 'Done',
        },
      })
    ).toThrow(/mismatched/)
    expect(snapshot.workItems[0].status).toBe('waiting')
  })

  it.each(
    [['approved', 'done'], ['changes-requested', 'ready'], ['commented', 'waiting']] as const,
  )(
    'maps review outcome %s to %s and records the transition',
    (outcome, status) => {
      const result = complete(opened(), outcome)
      expect(result.snapshot.workItems[0]).toMatchObject({
        status,
        review: { state: 'completed', outcome, handoffId },
      })
      expect(JSON.parse(result.event.transition!.from)).toMatchObject({
        state: 'open',
        status: 'waiting',
        handoffId,
      })
      expect(JSON.parse(result.event.transition!.to)).toMatchObject({
        state: 'completed',
        status,
        outcome,
      })
    },
  )

  it('does not treat a comment as approval when work is subsequently completed', () => {
    const commented = complete(opened(), 'commented').snapshot
    const done =
      applyCommand(commented, { type: 'work-item-update', id: 'P', data: { status: 'done' } })
        .snapshot
    expect(done.workItems[0]).toMatchObject({
      status: 'done',
      review: { state: 'completed', outcome: 'commented' },
    })
  })

  it('sets blocked status for a blocked handoff and refuses manual completion', () => {
    const result = applyCommand(base, {
      type: 'review-set',
      id: 'P',
      data: {
        state: 'blocked',
        worktree: '/repo',
        branch: 'main',
        checks: 'pending',
        next: 'Ask',
        reason: 'Permission',
        humanAction: 'Grant access',
      },
    })
    expect(result.snapshot.workItems[0]).toMatchObject({
      status: 'blocked',
      review: { state: 'blocked', humanAction: 'Grant access' },
    })
    expect(() =>
      applyCommand(result.snapshot, { type: 'work-item-update', id: 'P', data: { status: 'done' } })
    ).toThrow(/done status/)
  })

  it.each(['ready', 'active'] as const)(
    'supersedes blocked review preparation on explicit restart to %s',
    status => {
      const initial: Snapshot = {
        ...base,
        workItems: [...base.workItems, {
          id: 'Q',
          title: 'Dependent',
          thread: 'T',
          status: 'ready',
          dependsOn: ['P'],
        }],
      }
      const blocked = applyCommand(initial, {
        type: 'review-set',
        id: 'P',
        data: {
          state: 'blocked',
          worktree: '/repo',
          branch: 'main',
          revision,
          window: 'review',
          checks: 'pending',
          next: 'Ask',
          reason: 'Permission',
          humanAction: 'Grant access',
        },
      }).snapshot
      expect(statusReport(blocked, 'attention').workItems.map(workItem => workItem.id)).toEqual([
        'P',
      ])
      expect(() =>
        applyCommand(blocked, {
          type: 'work-item-update',
          id: 'P',
          data: { status: 'done', reviewMode: 'agent' },
        })
      ).toThrow(/done status/)
      const restarted = applyCommand(blocked, {
        type: 'work-item-update',
        id: 'P',
        data: { status },
      })
      expect(restarted.snapshot.workItems[0].review).toMatchObject({
        state: 'superseded',
        previous: {
          state: 'blocked',
          worktree: '/repo',
          branch: 'main',
          revision,
          window: 'review',
          checks: 'pending',
          next: 'Ask',
          reason: 'Permission',
          humanAction: 'Grant access',
        },
      })
      expect(JSON.parse(restarted.event.transition!.from)).toMatchObject({
        status: 'blocked',
        review: { state: 'blocked', reason: 'Permission' },
      })
      expect(JSON.parse(restarted.event.transition!.to)).toMatchObject({
        status,
        review: { state: 'superseded', previous: { humanAction: 'Grant access' } },
      })
      expect(statusReport(restarted.snapshot, 'attention').workItems).toEqual([])
      expect(statusReport(restarted.snapshot, 'actionable').workItems.map(workItem => workItem.id))
        .toEqual(
          status === 'ready' ? ['P'] : [],
        )
      expect(() =>
        applyCommand(restarted.snapshot, {
          type: 'work-item-update',
          id: 'P',
          data: { status: 'done' },
        })
      ).toThrow(/done status/)
      const completed = applyCommand(restarted.snapshot, {
        type: 'work-item-update',
        id: 'P',
        data: { status: 'done', reviewMode: 'agent' },
      }).snapshot
      expect(statusReport(completed, 'actionable').workItems.map(workItem => workItem.id)).toEqual([
        'Q',
      ])
    },
  )

  it('releases a dependent only after a fresh matched approval following a restart', () => {
    const initial: Snapshot = {
      ...base,
      workItems: [...base.workItems, {
        id: 'Q',
        title: 'Dependent',
        thread: 'T',
        status: 'ready',
        dependsOn: ['P'],
      }],
    }
    const approved = complete(opened(initial), 'approved').snapshot
    expect(statusReport(approved, 'actionable').workItems.map(workItem => workItem.id)).toEqual([
      'Q',
    ])
    const restarted =
      applyCommand(approved, { type: 'work-item-update', id: 'P', data: { status: 'active' } })
        .snapshot
    expect(statusReport(restarted, 'actionable').workItems).toEqual([])
    expect(() => complete(restarted, 'approved')).toThrow(/mismatched/)
    const freshId = '123e4567-e89b-42d3-a456-426614174001'
    const fresh = applyCommand(restarted, { type: 'review-set', id: 'P', data: open }, {
      createId: () => freshId,
    }).snapshot
    expect(() => complete(fresh, 'approved')).toThrow(/mismatched/)
    expect(statusReport(fresh, 'actionable').workItems).toEqual([])
    const reapproved = applyCommand(fresh, {
      type: 'review-complete',
      id: 'P',
      data: {
        handoffId: freshId,
        revision,
        lumiere,
        outcome: 'approved',
        next: 'Done',
      },
    }).snapshot
    expect(reapproved.workItems[0]).toMatchObject({
      status: 'done',
      review: { state: 'completed', outcome: 'approved', handoffId: freshId },
    })
    expect(statusReport(reapproved, 'actionable').workItems.map(workItem => workItem.id)).toEqual([
      'Q',
    ])
  })

  it.each(['ready', 'active'] as const)(
    'supersedes an approval on restart to %s and prevents stale release',
    status => {
      const approved = complete(opened(), 'approved').snapshot
      const restarted = applyCommand(approved, {
        type: 'work-item-update',
        id: 'P',
        data: { status },
      })
      expect(restarted.snapshot.workItems[0]).toMatchObject({
        status,
        review: { state: 'superseded', previous: { outcome: 'approved', handoffId } },
      })
      expect(JSON.parse(restarted.event.transition!.to)).toMatchObject({
        status,
        review: { state: 'superseded' },
      })
      expect(() =>
        applyCommand(restarted.snapshot, {
          type: 'work-item-update',
          id: 'P',
          data: { status: 'done' },
        })
      ).toThrow(/done status/)
      expect(() => complete(restarted.snapshot, 'approved')).toThrow(/mismatched/)
    },
  )

  it('supersedes an open handoff when work resumes and rejects its late result', () => {
    const restarted = applyCommand(opened(), {
      type: 'work-item-update',
      id: 'P',
      data: { status: 'ready' },
    })
    expect(restarted.snapshot.workItems[0].review).toMatchObject({
      state: 'superseded',
      previous: { state: 'open', handoffId },
    })
    expect(() => complete(restarted.snapshot, 'approved')).toThrow(/mismatched/)
    expect(() =>
      applyCommand(restarted.snapshot, {
        type: 'work-item-update',
        id: 'P',
        data: { status: 'done' },
      })
    ).toThrow(/done status/)
  })

  it('allows completion without a human handoff regardless of review mode', () => {
    const result = applyCommand(base, {
      type: 'work-item-update',
      id: 'P',
      data: { status: 'done', reviewMode: 'human' },
    })
    expect(result.snapshot.workItems[0]).toMatchObject({ status: 'done', reviewMode: 'human' })
    expect(result.snapshot.workItems[0].review).toBeUndefined()
  })

  it('permits explicit agent-only completion after superseding a handoff', () => {
    const restarted = applyCommand(opened(), {
      type: 'work-item-update',
      id: 'P',
      data: { status: 'active', reviewMode: 'agent' },
    }).snapshot
    const done =
      applyCommand(restarted, { type: 'work-item-update', id: 'P', data: { status: 'done' } })
        .snapshot
    expect(done.workItems[0]).toMatchObject({
      status: 'done',
      reviewMode: 'agent',
      review: { state: 'superseded', previous: { handoffId } },
    })
  })

  it('clears and audits needsHuman when leaving waiting', () => {
    const waiting: Snapshot = {
      ...base,
      workItems: [{ ...base.workItems[0], status: 'waiting', needsHuman: true }],
    }
    const result = applyCommand(waiting, {
      type: 'work-item-update',
      id: 'P',
      data: { status: 'active' },
    })
    expect(result.snapshot.workItems[0]).not.toHaveProperty('needsHuman')
    expect(JSON.parse(result.event.transition!.from)).toMatchObject({ needsHuman: true })
    expect(JSON.parse(result.event.transition!.to)).toMatchObject({ needsHuman: null })
    expect(() =>
      applyCommand(base, { type: 'work-item-update', id: 'P', data: { needsHuman: true } })
    )
      .toThrow(/needsHuman/)
  })

  it('preserves focus validation and return navigation', () => {
    expect(() => applyCommand(base, { type: 'focus', id: 'missing' })).toThrow(/Unknown thread/)
    const focused = applyCommand(base, { type: 'focus', id: 'T' }).snapshot
    expect(focused.focus).toBe('T')
    expect(() => applyCommand(focused, { type: 'return' })).toThrow(/No return point/)
  })
})

describe('session guidance', () => {
  it('reads old snapshots and preserves task navigation while tracking review and history', () => {
    const added = applyCommand(base, {
      type: 'guidance-add',
      data: { text: ' Verify facts ', scope: 'session', source: 'notes' },
    })
    expect(added.snapshot.guidance).toEqual([{
      id: 'g1',
      text: 'Verify facts',
      scope: 'session',
      source: 'notes',
      status: 'active',
      reviewed: false,
    }])
    expect(added.snapshot.focus).toBe(base.focus)
    expect(added.snapshot.workItems).toEqual(base.workItems)
    expect(added.event.transition?.from).toBe('absent')
    const reviewed = applyCommand(added.snapshot, { type: 'guidance-review', id: 'g1' }).snapshot
    expect(reviewed.guidance?.[0]).toMatchObject({ status: 'active', reviewed: true })
    const unchanged = applyCommand(reviewed, {
      type: 'guidance-update',
      id: 'g1',
      data: { text: ' Verify facts ' },
    }).snapshot
    expect(unchanged.guidance?.[0].reviewed).toBe(true)
    const edited = applyCommand(unchanged, {
      type: 'guidance-update',
      id: 'g1',
      data: { text: 'Verify scope', source: null },
    })
    expect(edited.snapshot.guidance?.[0]).toEqual({
      id: 'g1',
      text: 'Verify scope',
      scope: 'session',
      status: 'active',
      reviewed: false,
    })
    expect(JSON.parse(edited.event.transition!.from)).toMatchObject({
      text: 'Verify facts',
      reviewed: true,
    })
    expect(JSON.parse(edited.event.transition!.to)).toMatchObject({
      text: 'Verify scope',
      reviewed: false,
    })
    const ended = applyCommand(edited.snapshot, { type: 'guidance-supersede', id: 'g1' }).snapshot
    expect(ended.guidance?.[0].status).toBe('superseded')
    expect(() => applyCommand(ended, { type: 'guidance-review', id: 'g1' })).toThrow()
    const second =
      applyCommand(ended, { type: 'guidance-add', data: { text: 'Check tests', scope: 'work' } })
        .snapshot
    expect(
      applyCommand(second, { type: 'guidance-dismiss', id: 'g2' }).snapshot.guidance?.[1].status,
    ).toBe('dismissed')
  })

  it('rejects invalid edits and caller-controlled status without changing the snapshot', () => {
    expect(() =>
      applyCommand(base, {
        type: 'guidance-add',
        data: { text: 'x', scope: 's', status: 'active' },
      })
    ).toThrow()
    expect(() => applyCommand(base, { type: 'guidance-add', data: { text: 'a\nb', scope: 's' } }))
      .toThrow()
    const snapshot =
      applyCommand(base, { type: 'guidance-add', data: { text: 'x', scope: 's' } }).snapshot
    for (const data of [{}, { status: 'dismissed' }, { text: null }, { references: [null] }]) {
      expect(() => applyCommand(snapshot, { type: 'guidance-update', id: 'g1', data })).toThrow()
    }
    expect(snapshot.guidance?.[0]).toMatchObject({ status: 'active', text: 'x' })
  })
})
