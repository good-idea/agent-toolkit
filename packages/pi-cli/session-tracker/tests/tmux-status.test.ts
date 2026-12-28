import type { Snapshot } from '@good-idea/session-tracker'
import { describe, expect, it } from 'vitest'
import { tmuxTrackerStatus } from '../extensions/tmux-status.js'

const snapshot: Snapshot = {
  version: 2,
  focus: null,
  returnTo: [],
  threads: [{ id: 'topic', title: 'Topic', status: 'ready' }],
  workItems: [],
}
const threads = snapshot.threads
const ready = { id: 'ready', thread: 'topic', title: 'Ready', status: 'ready' } as const
const active = { ...ready, id: 'active', status: 'active' } as const
const blocked = { ...ready, id: 'blocked', status: 'blocked' } as const
const unresolved: Snapshot['workItems'][number] = { ...ready, dependsOn: ['unresolved'] }
const review: Snapshot['workItems'][number] = {
  ...ready,
  id: 'review',
  status: 'waiting',
  review: {
    state: 'open',
    handoffId: '8c5a3427-1723-4bdd-8073-decba33088c6',
    worktree: '/tmp/review',
    branch: 'topic',
    revision: `${'a'.repeat(40)}..${'b'.repeat(40)}`,
    window: 'review',
    checks: 'Passed',
    next: 'Review',
    lumiere: { target: `commit:${'b'.repeat(40)}`, windowId: '@1', paneId: '%1' },
  },
}

describe('tmux tracker status', () => {
  it.each(
    [
      [
        'running with tracked active work, a review and a blocker',
        true,
        [active, blocked, review],
        'active',
      ],
      ['running a turn with only blocked work', true, [blocked], 'blocked'],
      ['running a turn with a review but no active work', true, [ready, review], 'waiting'],
      ['running a turn with ready but no active work', true, [ready], 'ready'],
      ['open review and a blocker', false, [ready, blocked, review], 'waiting'],
      ['blocker and ready work', false, [ready, blocked], 'blocked'],
      ['actionable work', false, [ready], 'ready'],
      ['dependency not finished', false, [unresolved], 'blocked'],
      ['active work item but no live Pi run', false, [active], undefined],
      [
        'working-tree review waiting for human feedback without a pinned review record',
        false,
        [{ ...ready, status: 'waiting', needsHuman: true }],
        'waiting',
      ],
      ['waiting on an external event', false, [{ ...ready, status: 'waiting' }], 'waiting'],
      ['finished work during a run', true, [{ ...ready, status: 'done' }], undefined],
      ['no work', true, [], undefined],
    ] as const,
  )('uses the right priority for %s', (_label, running, items, expected) => {
    expect(tmuxTrackerStatus({ ...snapshot, workItems: [...items] }, running)).toBe(expected)
  })

  it('does not show work in a descendant of a parked thread', () => {
    const view: Snapshot = {
      ...snapshot,
      threads: [...threads, { id: 'parked', title: 'Parked', status: 'parked' }, {
        id: 'child',
        title: 'Child',
        status: 'active',
        parent: 'parked',
      }],
      workItems: [ready, { ...blocked, thread: 'child' }, { ...review, thread: 'child' }],
    }
    expect(tmuxTrackerStatus(view, false)).toBe('ready')
  })
})
