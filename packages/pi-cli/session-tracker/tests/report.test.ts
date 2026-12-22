import { expect, test } from 'vitest'
import { parseSnapshot, type Snapshot } from '../src/model.js'
import { statusDisplay, statusMarkdown, statusReport } from '../src/report.js'

const snapshot = parseSnapshot({
  version: 2,
  focus: 't',
  returnTo: [],
  threads: [
    { id: 't', title: 'Main', status: 'active' },
    { id: 'done', title: 'Finished', status: 'done' },
    { id: 'open', title: 'Open', status: 'parked' },
  ],
  workItems: [
    { id: '01', title: 'Complete', thread: 't', status: 'done' },
    {
      id: '02',
      title: 'Ready',
      thread: 't',
      status: 'ready',
      reviewMode: 'human',
      dependsOn: ['01', 'done'],
    },
    {
      id: '03',
      title: 'Blocked prerequisite',
      thread: 't',
      status: 'ready',
      dependsOn: ['open'],
    },
    { id: '04', title: 'In progress', thread: 't', status: 'active' },
    { id: '05', title: 'Waiting', thread: 't', status: 'waiting', needsHuman: true },
    { id: '06', title: 'External', thread: 't', status: 'waiting' },
    { id: '07', title: 'Ready too', thread: 't', status: 'ready' },
    { id: '08', title: 'Review ready', thread: 't', status: 'ready' },
    { id: '09', title: 'Approved', thread: 't', status: 'done' },
    { id: '10', title: 'Ready after approval', thread: 't', status: 'ready', dependsOn: ['09'] },
  ],
})

test('views distinguish completed prerequisites, work in progress and actual human attention', () => {
  expect(statusReport(snapshot, 'full').workItems.map(p => p.id)).toEqual([
    '01',
    '02',
    '03',
    '04',
    '05',
    '06',
    '07',
    '08',
    '09',
    '10',
  ])
  expect(statusReport(snapshot, 'actionable').workItems.map(p => p.id)).toEqual([
    '02',
    '07',
    '08',
    '10',
  ])
  expect(statusReport(snapshot, 'attention').workItems.map(p => p.id)).toEqual(['05'])
  expect(statusReport(snapshot, 'full').workItems.find(p => p.id === '02')).toMatchObject({
    reviewMode: 'human',
    status: 'ready',
  })
})

test('markdown treats untrusted text and line breaks as data, not markup or table syntax', () => {
  const input = parseSnapshot({
    version: 2,
    focus: 't',
    returnTo: [],
    threads: [{
      id: 't',
      title: 'A | **bold**\n<script>',
      status: 'active',
      next: 'first\n- injected',
    }],
    workItems: [{
      id: '01',
      thread: 't',
      title: '[link](bad)',
      status: 'ready',
      statusNote: 'a | b',
      next: 'one\ntwo\twww.example.com\u001b',
    }],
  })
  const markdown = statusMarkdown(statusReport(input, 'full'))
  expect(markdown).toContain('A &#124; &#42;&#42;bold&#42;&#42;<br>&#60;script&#62;')
  expect(markdown).toContain('first<br>- injected')
  expect(markdown).toContain('&#91;link&#93;(bad)')
  expect(markdown).toContain('a &#124; b')
  expect(markdown).toContain('one<br>two&#92;u{9}www&#46;example.com&#92;u{1B}')
  expect(markdown).toContain('| ID | Title | Status | Note | Next |')
  expect(markdown).toContain(
    '| 01 | &#91;link&#93;(bad) | t | ready | undecided | no |',
  )
})

test('active or changes-requested human review prevents a done prerequisite from releasing its dependent', () => {
  const base = {
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [
      { id: 'a', title: 'Prerequisite', thread: 't', status: 'done' },
      { id: 'b', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['a'] },
    ],
  }
  const details = {
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
    window: 's:1 review',
    lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
    checks: 'passed',
    next: 'Review',
  }
  const actionable = (review: object, status = 'done') => {
    /* Defend reports against stale combinations even if current writes reject them. */
    const input = {
      ...base,
      workItems: [{ ...base.workItems[0], status, review }, base.workItems[1]],
    } as Snapshot
    return statusReport(input, 'actionable').workItems.map(workItem => workItem.id)
  }
  expect(statusReport(parseSnapshot(base), 'actionable').workItems.map(workItem => workItem.id))
    .toEqual([
      'b',
    ])
  expect(
    actionable({
      state: 'blocked',
      worktree: '/tmp/worktree',
      branch: 'feature',
      checks: 'passed',
      next: 'Ask',
      reason: 'Permission',
    }),
  ).toEqual([])
  expect(actionable({ ...details, state: 'open' })).toEqual([])
  expect(actionable({ ...details, state: 'completed', outcome: 'changes-requested' })).toEqual([])
  expect(actionable({ ...details, state: 'completed', outcome: 'approved' }, 'done')).toEqual([
    'b',
  ])
})

test('remediation requires completed prerequisites and stops when work is already underway', () => {
  const review = {
    state: 'completed',
    outcome: 'changes-requested',
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
    window: 's:1 review',
    lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
    checks: 'passed',
    next: 'Fix',
  }
  const workItem = (id: string, status: string, extra: object = {}) => ({
    id,
    title: id,
    thread: 't',
    status,
    review,
    ...extra,
  })
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }, {
      id: 'wait',
      title: 'Wait',
      status: 'blocked',
    }],
    workItems: [
      workItem('remediate', 'ready'),
      workItem('ready', 'ready'),
      workItem('review', 'ready'),
      workItem('another', 'ready'),
      workItem('prerequisite', 'ready', { dependsOn: ['wait'] }),
      workItem('parked', 'parked'),
      workItem('blocked', 'blocked'),
      workItem('working', 'active'),
      workItem('reviewing', 'active'),
      workItem('feedback', 'waiting', { needsHuman: true }),
      workItem('old-approval', 'done', { review: { ...review, outcome: 'approved' } }),
    ],
  })
  expect(statusReport(input, 'actionable').workItems.map(p => p.id)).toEqual([
    'remediate',
    'ready',
    'review',
    'another',
  ])
  expect(statusReport(input, 'attention').workItems.map(p => p.id)).toEqual(['feedback'])
})

test('superseded handoffs show their next step without releasing dependents or demanding human attention', () => {
  const review = {
    state: 'superseded',
    next: 'Record a fresh review',
    previous: {
      state: 'completed',
      outcome: 'approved',
      handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
      worktree: '/tmp/worktree',
      branch: 'feature',
      revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
      window: 's:1 review',
      lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
      checks: 'passed',
      next: 'Done',
    },
  }
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [
      { id: 'a', title: 'Revised', thread: 't', status: 'ready', review },
      { id: 'b', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['a'] },
    ],
  })
  expect(statusReport(input, 'attention').workItems).toEqual([])
  expect(statusReport(input, 'actionable').workItems.map(workItem => workItem.id)).toEqual(['a'])
  expect(statusMarkdown(statusReport(input, 'full'))).toContain(
    'superseded&#58; previous completed review; next&#58; Record a fresh review',
  )
})

test('superseded evidence releases dependents only after explicit agent-only completion', () => {
  const details = {
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
    window: 's:1 review',
    lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
    checks: 'passed',
    next: 'Fix',
  }
  const superseded = {
    state: 'superseded',
    previous: { ...details, state: 'completed', outcome: 'changes-requested' },
    next: 'Record a fresh review',
  }
  const cases = [
    { mode: 'agent', status: 'done', review: superseded, expected: ['b'] },
    { mode: 'human', status: 'done', review: superseded, expected: [] },
    { mode: undefined, status: 'done', review: superseded, expected: [] },
    { mode: 'agent', status: 'active', review: superseded, expected: [] },
    { mode: 'agent', status: 'ready', review: superseded, expected: ['a'] },
    {
      mode: 'agent',
      status: 'done',
      review: { ...details, state: 'open' },
      expected: [],
    },
    {
      mode: 'agent',
      status: 'done',
      review: {
        state: 'blocked',
        worktree: '/tmp/worktree',
        branch: 'feature',
        checks: 'pending',
        next: 'Ask',
        reason: 'Permission',
      },
      expected: [],
    },
    {
      mode: 'agent',
      status: 'done',
      review: { ...details, state: 'completed', outcome: 'changes-requested' },
      expected: [],
    },
  ]
  for (const { mode, status, review, expected } of cases) {
    /* Include stale combinations to verify none can release a dependent. */
    const input = {
      version: 2,
      focus: null,
      returnTo: [],
      threads: [{ id: 't', title: 'Work', status: 'active' }],
      workItems: [
        {
          id: 'a',
          title: 'Prerequisite',
          thread: 't',
          status,
          ...(mode ? { reviewMode: mode } : {}),
          review,
        },
        { id: 'b', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['a'] },
      ],
    } as Snapshot
    expect(
      statusReport(input, 'actionable').workItems.map(workItem => workItem.id),
      `${mode ?? 'undecided'} ${status} ${review.state}`,
    ).toEqual(expected)
    if (mode === 'agent' && status === 'done' && review.state === 'superseded') {
      expect(statusReport(input, 'full').workItems[0]).toMatchObject({
        status: 'done',
        reviewMode: 'agent',
        review: { state: 'superseded' },
      })
    }
  }
})

test('display colors show readiness without treating planned review as readiness', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [
      { id: 'ready', title: 'Ready', thread: 't', status: 'ready', reviewMode: 'human' },
      { id: 'external', title: 'External', thread: 't', status: 'waiting' },
      { id: 'human', title: 'Human', thread: 't', status: 'waiting', needsHuman: true },
      { id: 'blocked', title: 'Blocked', thread: 't', status: 'blocked' },
      { id: 'dependent', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['blocked'] },
      { id: 'parked', title: 'Parked', thread: 't', status: 'parked' },
      { id: 'done', title: 'Done', thread: 't', status: 'done' },
      { id: 'active', title: 'Active', thread: 't', status: 'active' },
      {
        id: 'technical',
        title: 'Technical',
        thread: 't',
        status: 'ready',
        review: {
          state: 'blocked',
          worktree: '/tmp/worktree',
          branch: 'feature',
          checks: 'pending',
          next: 'Fix',
          reason: 'Failure',
        },
      },
    ],
  })
  const display = statusDisplay(input, 'full')
  expect(Object.fromEntries(display.colors)).toEqual({
    ready: 'success',
    external: 'warning',
    human: 'warning',
    blocked: 'error',
    dependent: 'error',
    parked: 'muted',
    done: 'success',
    active: 'accent',
    technical: 'error',
  })
  expect(statusReport(input, 'attention').workItems.map(p => p.id)).toEqual(['human'])
  expect(statusReport(input, 'actionable').workItems.map(p => p.id)).toEqual(['ready'])
})

test('open review and blocked review with human action require attention, technical blockers do not', () => {
  const details = {
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
    window: 's:1 review',
    lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
    checks: 'passed',
    next: 'Review',
  }
  const blocked = {
    state: 'blocked',
    worktree: '/tmp/worktree',
    branch: 'feature',
    checks: 'pending',
    next: 'Fix',
    reason: 'Failure',
  }
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [
      {
        id: 'open',
        title: 'Open',
        thread: 't',
        status: 'waiting',
        review: { ...details, state: 'open' },
      },
      {
        id: 'ask',
        title: 'Ask',
        thread: 't',
        status: 'blocked',
        review: { ...blocked, humanAction: 'Grant access' },
      },
      { id: 'technical', title: 'Technical', thread: 't', status: 'blocked', review: blocked },
    ],
  })
  expect(statusReport(input, 'attention').workItems.map(p => p.id)).toEqual(['open', 'ask'])
  expect(statusReport(input, 'actionable').workItems).toEqual([])
  expect(Object.fromEntries(statusDisplay(input, 'full').colors)).toEqual({
    open: 'warning',
    ask: 'error',
    technical: 'error',
  })
})

test('ready handoff blockers override color while other statuses retain their own color', () => {
  const blocked = {
    state: 'blocked',
    worktree: '/tmp/work',
    branch: 'work',
    checks: 'pending',
    reason: 'Permission',
    humanAction: 'Ask',
    next: 'Ask',
  }
  const open = {
    state: 'open',
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/work',
    branch: 'work',
    revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
    window: 'review',
    lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
    checks: 'passed',
    next: 'Wait',
  }
  /* Exercise stale combinations too: status color must not imply review approval. */
  const input = {
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [
      { id: 'blocked', thread: 't', title: 'Blocked', status: 'ready', review: blocked },
      { id: 'open', thread: 't', title: 'Open', status: 'ready', review: open },
      { id: 'done', thread: 't', title: 'Done', status: 'done', review: open, dependsOn: ['t'] },
      { id: 'active', thread: 't', title: 'Active', status: 'active', review: blocked },
      { id: 'parked', thread: 't', title: 'Parked', status: 'parked', dependsOn: ['t'] },
    ],
  } as Snapshot
  expect(Object.fromEntries(statusDisplay(input, 'full').colors)).toEqual({
    blocked: 'error',
    open: 'warning',
    done: 'success',
    active: 'accent',
    parked: 'muted',
  })
  expect(statusReport(input, 'actionable').workItems).toEqual([])
  expect(statusReport(input, 'attention').workItems.map(workItem => workItem.id)).toEqual([
    'blocked',
    'open',
    'done',
    'active',
  ])
})

test('parked owning threads defer ready workItems without hiding human attention', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Deferred', status: 'parked' }, {
      id: 'u',
      title: 'Open',
      status: 'active',
    }],
    workItems: [
      { id: 'a', thread: 't', title: 'Deferred ready', status: 'ready' },
      { id: 'b', thread: 'u', title: 'Ready', status: 'ready' },
      { id: 'c', thread: 't', title: 'Human', status: 'waiting', needsHuman: true },
    ],
  })
  expect(statusReport(input, 'actionable').workItems.map(workItem => workItem.id)).toEqual(['b'])
  expect(statusReport(input, 'attention').workItems.map(workItem => workItem.id)).toEqual(['c'])
})
