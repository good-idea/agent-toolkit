import { expect, test } from 'vitest'
import { parseSnapshot } from '../model.js'
import { statusMarkdown, statusReport } from '../report.js'

const snapshot = parseSnapshot({
  version: 1,
  focus: 't',
  returnTo: [],
  threads: [
    { id: 't', title: 'Main', status: 'active' },
    { id: 'done', title: 'Finished', status: 'done' },
    { id: 'open', title: 'Open', status: 'parked' },
  ],
  patches: [
    { id: '01', title: 'Complete', thread: 't', status: 'agent-reviewed' },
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
      status: 'needs-review',
      dependsOn: ['open'],
    },
    { id: '04', title: 'In progress', thread: 't', status: 'implementing' },
    { id: '05', title: 'Waiting', thread: 't', status: 'human-review' },
    { id: '06', title: 'Feedback', thread: 't', status: 'needs-feedback' },
    { id: '07', title: 'Not authorized', thread: 't', status: 'ready' },
    { id: '08', title: 'Review ready', thread: 't', status: 'needs-review' },
    { id: '09', title: 'Approved', thread: 't', status: 'approved' },
    { id: '10', title: 'Ready after approval', thread: 't', status: 'ready', dependsOn: ['09'] },
  ],
  batch: { approved: ['02', '03', '04', '08', '10'] },
})

test('views distinguish authorization, completed prerequisites, work in progress and actual human attention', () => {
  expect(statusReport(snapshot, 'full').patches.map(p => p.id)).toEqual([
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
  expect(statusReport(snapshot, 'batch').patches.map(p => p.id)).toEqual([
    '02',
    '03',
    '04',
    '08',
    '10',
  ])
  expect(statusReport(snapshot, 'actionable').patches.map(p => p.id)).toEqual(['02', '08', '10'])
  expect(statusReport(snapshot, 'attention').patches.map(p => p.id)).toEqual(['05', '06'])
  expect(statusReport(snapshot, 'full').patches.find(p => p.id === '02')).toMatchObject({
    reviewMode: 'human',
    batchAuthorized: true,
    status: 'ready',
  })
  const empty = statusReport({ ...snapshot, batch: { approved: [] } }, 'batch')
  expect(empty.patches).toEqual([])
  expect(statusMarkdown(empty)).toContain('No patches in this view.')
})

test('markdown treats untrusted text and line breaks as data, not markup or table syntax', () => {
  const input = parseSnapshot({
    version: 1,
    focus: 't',
    returnTo: [],
    threads: [{
      id: 't',
      title: 'A | **bold**\n<script>',
      status: 'active',
      next: 'first\n- injected',
    }],
    patches: [{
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
    '| 01 | &#91;link&#93;(bad) | t | ready | not authorized | undecided | no |',
  )
})

test('active or changes-requested human review prevents an agent-reviewed prerequisite from releasing its dependent', () => {
  const base = {
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    patches: [
      { id: 'a', title: 'Prerequisite', thread: 't', status: 'agent-reviewed' },
      { id: 'b', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['a'] },
    ],
    batch: { approved: ['b'] },
  }
  const details = {
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: 'a'.repeat(40),
    window: 's:1 review',
    tuicrPath: '/tmp/review.json',
    checks: 'passed',
    next: 'Review',
  }
  const actionable = (review: object, status = 'agent-reviewed') => {
    const input = parseSnapshot({
      ...base,
      patches: [{ ...base.patches[0], status, review }, base.patches[1]],
    })
    return statusReport(input, 'actionable').patches.map(patch => patch.id)
  }
  expect(statusReport(parseSnapshot(base), 'actionable').patches.map(patch => patch.id)).toEqual([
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
  expect(actionable({ ...details, state: 'completed', outcome: 'approved' }, 'approved')).toEqual([
    'b',
  ])
})

test('remediation requires authorization and completed prerequisites and stops when work is already underway', () => {
  const review = {
    state: 'completed',
    outcome: 'changes-requested',
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: 'a'.repeat(40),
    window: 's:1 review',
    tuicrPath: '/tmp/review.json',
    checks: 'passed',
    next: 'Fix',
  }
  const patch = (id: string, status: string, extra: object = {}) => ({
    id,
    title: id,
    thread: 't',
    status,
    review,
    ...extra,
  })
  const input = parseSnapshot({
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }, {
      id: 'wait',
      title: 'Wait',
      status: 'blocked',
    }],
    patches: [
      patch('remediate', 'agent-reviewed'),
      patch('ready', 'ready'),
      patch('review', 'needs-review'),
      patch('unauthorized', 'agent-reviewed'),
      patch('prerequisite', 'agent-reviewed', { dependsOn: ['wait'] }),
      patch('parked', 'parked'),
      patch('blocked', 'blocked'),
      patch('implementing', 'implementing'),
      patch('reviewing', 'reviewing'),
      patch('feedback', 'needs-feedback'),
      patch('old-approval', 'agent-reviewed', { review: { ...review, outcome: 'approved' } }),
    ],
    batch: {
      approved: [
        'remediate',
        'ready',
        'review',
        'prerequisite',
        'parked',
        'blocked',
        'implementing',
        'reviewing',
        'feedback',
        'old-approval',
      ],
    },
  })
  expect(statusReport(input, 'actionable').patches.map(p => p.id)).toEqual([
    'remediate',
    'ready',
    'review',
  ])
  expect(statusReport(input, 'attention').patches.map(p => p.id)).toEqual(['feedback'])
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
      revision: 'a'.repeat(40),
      window: 's:1 review',
      tuicrPath: '/tmp/review.json',
      checks: 'passed',
      next: 'Done',
    },
  }
  const input = parseSnapshot({
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    patches: [
      { id: 'a', title: 'Revised', thread: 't', status: 'ready', review },
      { id: 'b', title: 'Dependent', thread: 't', status: 'ready', dependsOn: ['a'] },
    ],
    batch: { approved: ['a', 'b'] },
  })
  expect(statusReport(input, 'attention').patches).toEqual([])
  expect(statusReport(input, 'actionable').patches.map(patch => patch.id)).toEqual(['a'])
  expect(statusMarkdown(statusReport(input, 'full'))).toContain(
    'superseded&#58; previous completed review; next&#58; Record a fresh review',
  )
})

test('superseded evidence releases dependents only after explicit agent-only completion', () => {
  const details = {
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: 'a'.repeat(40),
    window: 's:1 review',
    tuicrPath: '/tmp/review.json',
    checks: 'passed',
    next: 'Fix',
  }
  const superseded = {
    state: 'superseded',
    previous: { ...details, state: 'completed', outcome: 'changes-requested' },
    next: 'Record a fresh review',
  }
  const cases = [
    { mode: 'agent', status: 'agent-reviewed', review: superseded, expected: ['b'] },
    { mode: 'human', status: 'agent-reviewed', review: superseded, expected: [] },
    { mode: undefined, status: 'agent-reviewed', review: superseded, expected: [] },
    { mode: 'agent', status: 'implementing', review: superseded, expected: [] },
    { mode: 'agent', status: 'ready', review: superseded, expected: [] },
    {
      mode: 'agent',
      status: 'agent-reviewed',
      review: { ...details, state: 'open' },
      expected: [],
    },
    {
      mode: 'agent',
      status: 'agent-reviewed',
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
      status: 'agent-reviewed',
      review: { ...details, state: 'completed', outcome: 'changes-requested' },
      expected: [],
    },
  ]
  for (const { mode, status, review, expected } of cases) {
    const input = parseSnapshot({
      version: 1,
      focus: null,
      returnTo: [],
      threads: [{ id: 't', title: 'Work', status: 'active' }],
      patches: [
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
      batch: { approved: ['b'] },
    })
    expect(
      statusReport(input, 'actionable').patches.map(patch => patch.id),
      `${mode ?? 'undecided'} ${status} ${review.state}`,
    ).toEqual(expected)
    if (mode === 'agent' && status === 'agent-reviewed' && review.state === 'superseded') {
      expect(statusReport(input, 'full').patches[0]).toMatchObject({
        status: 'agent-reviewed',
        reviewMode: 'agent',
        review: { state: 'superseded' },
      })
    }
  }
})
