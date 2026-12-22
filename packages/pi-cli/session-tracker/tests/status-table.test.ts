import type { Theme } from '@earendil-works/pi-coding-agent'
import { stripTerminalSequences, visibleWidth } from '@earendil-works/pi-tui'
import { expect, test } from 'vitest'
import { renderStatusTable, renderTrackerGuide } from '../extensions/status-table.js'
import { parseSnapshot } from '../src/model.js'
import { statusDisplay, statusReport } from '../src/report.js'

/* Use real ANSI sequences so width assertions exercise the terminal utilities. */
const theme = {
  fg(color: string, text: string) {
    const codes: Record<string, number> = {
      accent: 34,
      warning: 33,
      success: 32,
      error: 31,
      muted: 90,
      text: 37,
    }
    return `\x1b[${codes[color]}m${text}\x1b[39m`
  },
  bold(text: string) {
    return `\x1b[1m${text}\x1b[22m`
  },
} as Theme

const snapshot = parseSnapshot({
  version: 2,
  focus: 't',
  returnTo: ['old'],
  threads: [
    { id: 't', title: '主題', status: 'active', next: 'Continue work', statusNote: 'A note' },
    { id: 'old', title: 'Previous', status: 'parked' },
  ],
  workItems: [{
    id: '01',
    title: 'Review display',
    thread: 't',
    status: 'blocked',
    next: 'Ask first',
    reviewMode: 'human',
    dependsOn: ['old'],
    review: {
      state: 'blocked',
      reason: 'Index is protected',
      humanAction: 'Grant permission',
      worktree: '/tmp/work',
      branch: 'work',
      checks: 'pending',
      next: 'Ask',
    },
  }],
})
function output(width: number, full = false): string {
  return renderStatusTable(statusReport(snapshot, 'full'), width, theme, full)
}
function expectFits(text: string, width: number): void {
  for (const line of text.split('\n')) {
    expect(visibleWidth(line), stripTerminalSequences(line)).toBeLessThanOrEqual(width)
  }
}
test('compact tables fit 76 columns and retain navigation and human blockers', () => {
  const rendered = output(76)
  const plain = stripTerminalSequences(rendered)
  expectFits(rendered, 76)
  expect(plain).toContain('Session status · All WorkItems')
  expect(rendered).toContain('\x1b[34m\x1b[1mSession status')
  expect(plain).toContain('Focus: t')
  expect(plain).toContain('Return trail: old')
  expect(plain).toContain('主題')
  expect(plain).toContain('Grant permission')
  expect(plain).toMatch(/│ ID\s+│ Thread\s+│ Title\s+│ Status\s+│ Next/)
  expect(plain).toContain('┌')
  expect(plain).toContain('├')
  expect(plain).toContain('└')
  expect(rendered).toContain('\x1b[34m\x1b[1mID')
  expect(rendered).toContain('\x1b[34m\x1b[1m主題')
  expect(rendered).toContain('\x1b[31mblocked')
  expect(rendered).toContain('\x1b[90m│')
})
test('section headers have exactly one preceding blank line in compact and full reports', () => {
  const empty = statusReport(
    parseSnapshot({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }),
    'full',
  )
  for (const report of [statusReport(snapshot, 'full'), empty]) {
    for (const full of [false, true]) {
      const lines = stripTerminalSequences(renderStatusTable(report, 76, theme, full)).split('\n')
      for (const header of ['Threads', 'WorkItems']) {
        const index = lines.indexOf(header)
        expect(index).toBeGreaterThan(1)
        expect(lines[index - 1]).toBe('')
        expect(lines[index - 2]).not.toBe('')
      }
    }
  }
})
test('workItem IDs show status and ownership in compact and full tables', () => {
  for (const full of [false, true]) {
    const rendered = output(110, full)
    const plain = stripTerminalSequences(rendered)
    expectFits(rendered, 110)
    expect(plain).toContain('● 01')
    expect(plain.split('WorkItems').at(-1)).toMatch(/│ Thread\s+│/)
    if (full) expect(plain).toContain('Thread: t')
  }
})
test('long workItem and thread IDs remain together when the display has room', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 'thread-long', title: 'Thread', status: 'active' }],
    workItems: [{ id: 'workItem-long', thread: 'thread-long', title: 'WorkItem', status: 'ready' }],
  })
  for (const width of [44, 76]) {
    const rendered = renderStatusTable(statusReport(input, 'full'), width, theme, false)
    expectFits(rendered, width)
    expect(stripTerminalSequences(rendered)).toContain('● workItem-long')
  }
})
test('full narrow display includes review and prerequisite details', () => {
  const rendered = output(35, true)
  const plain = stripTerminalSequences(rendered)
  expectFits(rendered, 35)
  for (
    const value of [
      'Review: human',
      'Waiting for human:\nyes',
      'Review preparation / Reason: Index\nis protected',
      'Review preparation / Human action:\nGrant permission',
      'Prerequisites: old',
      'Note: A note',
    ]
  ) {
    expect(plain).toContain(value)
  }
})
test('controls in stored data cannot inject terminal commands or extra rows', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'x\x1b[2J\n| injected\u202e', status: 'active' }],
    workItems: [],
  })
  const rendered = renderStatusTable(statusReport(input, 'full'), 76, theme, true)
  const plain = stripTerminalSequences(rendered)
  expect(plain).toContain('\\u{1B}[2J\\u{A}|')
  expect(plain).toContain('injected\\u{202E}')
  expect(rendered).not.toContain('\x1b[2J')
  expect(plain).toContain('No WorkItems in this view.')
  expectFits(rendered, 76)
})
test('empty reports and very narrow widths remain bounded', () => {
  const empty = statusReport(
    parseSnapshot({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }),
    'full',
  )
  const rendered = renderStatusTable(empty, 12, theme, true)
  expectFits(rendered, 12)
  expect(stripTerminalSequences(rendered)).toContain('No threads')
  expectFits(output(2, true), 2)
})
test('status colors distinguish work, review, approval and parked items', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [
      { id: 'a', thread: 't', title: 'A', status: 'active' },
      { id: 'b', thread: 't', title: 'B', status: 'waiting', needsHuman: true },
      { id: 'c', thread: 't', title: 'C', status: 'done' },
      { id: 'd', thread: 't', title: 'D', status: 'parked' },
    ],
  })
  const rendered = renderStatusTable(statusReport(input, 'full'), 76, theme, false)
  expect(rendered).toContain('\x1b[34mactive')
  expect(rendered).toContain('\x1b[33mwaiting')
  expect(rendered).toContain('\x1b[32mdone')
  expect(rendered).toContain('\x1b[90mparked')
})

test('compact display calls out an open human handoff without printing empty thread details', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [{
      id: 'p',
      title: 'Review',
      thread: 't',
      status: 'waiting',
      review: {
        state: 'open',
        handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
        worktree: '/tmp/work',
        branch: 'work',
        revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
        window: 'review-window',
        lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
        checks: 'passed',
        next: 'Collect feedback',
      },
    }],
  })
  const report = statusReport(input, 'full')
  const compact = stripTerminalSequences(renderStatusTable(report, 76, theme, false))
  expect(compact).toContain('p review open: review-window; next: Collect feedback')
  const full = stripTerminalSequences(renderStatusTable(report, 76, theme, true))
  expect(full).not.toContain('Details: t')
  expect(full).toContain('Waiting for human: yes')
  expect(full).toContain('Review preparation / Window: review-window')
})

test('compact views use solid markers and surface relevant notes', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'blocked', statusNote: 'Awaiting access' }],
    workItems: [
      {
        id: '001',
        thread: 't',
        title: 'One',
        status: 'blocked',
        statusNote: 'Permission required',
      },
      {
        id: '002',
        thread: 't',
        title: 'Two',
        status: 'waiting',
        needsHuman: true,
        statusNote: 'Feedback pending',
      },
      { id: '003', thread: 't', title: 'Three', status: 'ready', statusNote: 'Not a blocker' },
    ],
  })
  const report = statusReport(input, 'full')
  for (const width of [35, 76, 110]) {
    const rendered = renderStatusTable(report, width, theme, false)
    const plain = stripTerminalSequences(rendered)
    expectFits(rendered, width)
    expect(plain).toContain('● 001')
    expect(plain).toContain('t note: Awaiting access')
    expect(plain).toContain('001 note: Permission required')
    expect(plain).toContain('002 note: Feedback pending')
    expect(plain).not.toContain('Not a blocker')
  }
  const attention = stripTerminalSequences(
    renderStatusTable(statusReport(input, 'attention'), 76, theme, false),
  )
  expect(attention).toContain('Session status · Human attention')
  expect(attention).toContain('● 002')
  expect(attention).not.toContain('001 note')
  const full = stripTerminalSequences(renderStatusTable(report, 76, theme, true))
  expect(full).not.toContain('001 note:')
  expect(full).toContain('Note: Permission required')
})

test('compact display includes the note for a technically blocked review without human action', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Work', status: 'active' }],
    workItems: [{
      id: 'p',
      thread: 't',
      title: 'Review',
      status: 'blocked',
      statusNote: 'CI service is offline',
      review: {
        state: 'blocked',
        worktree: '/tmp/work',
        branch: 'work',
        checks: 'pending',
        reason: 'Checks unavailable',
        next: 'Retry checks',
      },
    }],
  })
  const report = statusReport(input, 'full')
  const compact = stripTerminalSequences(renderStatusTable(report, 76, theme, false))
  expect(compact).toContain('p review blocked: Checks unavailable')
  expect(compact).toContain('p note: CI service is offline')
  const full = stripTerminalSequences(renderStatusTable(report, 76, theme, true))
  expect(full).toContain('Waiting for human: no')
  expect(full).toContain('Note: CI service is offline')
  expect(full).not.toContain('p note:')
})

test('marker colors reflect readiness and human attention independently of filters', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: '018', title: 'Thread', status: 'active' }],
    workItems: [
      { id: '001', thread: '018', title: 'Ready', status: 'ready' },
      { id: '002', thread: '018', title: 'Also ready', status: 'ready' },
      { id: '003', thread: '018', title: 'Dependency', status: 'ready', dependsOn: ['004'] },
      { id: '004', thread: '018', title: 'Hidden', status: 'active' },
      { id: '005', thread: '018', title: 'Human', status: 'waiting', needsHuman: true },
      { id: '006', thread: '018', title: 'Blocked', status: 'blocked' },
      { id: '007', thread: '018', title: 'Neutral', status: 'active' },
    ],
  })
  for (const width of [35, 43, 44, 76, 110]) {
    const { report, colors } = statusDisplay(input, 'full')
    const rendered = renderStatusTable(report, width, theme, false, colors)
    const plain = stripTerminalSequences(rendered)
    expectFits(rendered, width)
    expect(plain).toContain('● 001')
    expect(plain.split('WorkItems').at(-1)).toMatch(width < 53 ? /thread: 018/ : /│ Thread\s+│/)
    expect(rendered).toContain('\x1b[32m●\x1b[39m')
    expect(rendered).toContain('\x1b[31m●\x1b[39m')
    expect(rendered).toContain('\x1b[33m●\x1b[39m')
    expect(rendered).toContain('\x1b[34m●\x1b[39m')
  }
  const { report, colors } = statusDisplay(input, 'full')
  const rendered = renderStatusTable(report, 76, theme, false, colors)
  const dependencyLine = rendered.split('\n').find(line => line.includes('003'))!
  expect(dependencyLine).toContain('\x1b[31m●')
  expect(stripTerminalSequences(rendered)).toContain('004')
})

test('filtered compact and full rows color solid status markers', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: '018', title: 'Thread', status: 'active' }],
    workItems: [
      { id: '001', thread: '018', title: 'Ready', status: 'ready' },
      { id: '002', thread: '018', title: 'Parked', status: 'parked' },
    ],
  })
  for (const view of ['full', 'actionable'] as const) {
    const { report, colors } = statusDisplay(input, view)
    for (const full of [false, true]) {
      for (const width of [35, 44, 110]) {
        const rendered = renderStatusTable(report, width, theme, full, colors)
        expectFits(rendered, width)
        expect(rendered).toContain('\x1b[32m●\x1b[39m\x1b[37m 001')
        if (view === 'full') expect(rendered).toContain('\x1b[90m●\x1b[39m\x1b[37m 002')
        else expect(stripTerminalSequences(rendered)).not.toContain('002')
      }
    }
  }
})

test('go color shows blocked reviews even when human action is needed', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: '018', title: 'Work', status: 'active' }],
    workItems: [
      {
        id: '001',
        thread: '018',
        title: 'Technical',
        status: 'blocked',
        review: {
          state: 'blocked',
          worktree: '/tmp/work',
          branch: 'work',
          checks: 'pending',
          reason: 'CI',
          next: 'Retry',
        },
      },
      {
        id: '002',
        thread: '018',
        title: 'Human',
        status: 'blocked',
        review: {
          state: 'blocked',
          worktree: '/tmp/work',
          branch: 'work',
          checks: 'pending',
          reason: 'Permission',
          humanAction: 'Approve',
          next: 'Ask',
        },
      },
    ],
  })
  const { report, colors } = statusDisplay(input, 'full')
  const rendered = renderStatusTable(report, 76, theme, false, colors)
  const lines = rendered.split('\n')
  expect(lines.find(line => line.includes('001'))).toContain('\x1b[31m●')
  expect(lines.find(line => line.includes('002'))).toContain('\x1b[31m●')
})

test('field guide shows themed status markers and remains bounded at narrow widths', () => {
  for (const width of [2, 12, 35, 76, 110]) {
    const rendered = renderTrackerGuide(width, theme)
    expectFits(rendered, width)
  }
  const rendered = renderTrackerGuide(110, theme)
  const plain = stripTerminalSequences(rendered)
  expect(plain).toContain(
    "If you're switching what you're working toward, it's probably a thread.\nIf you're breaking down how to accomplish it, it's probably a WorkItem.",
  )
  expect(rendered).toContain("\x1b[1mIf you're switching")
  expect(rendered).toContain("\x1b[1mIf you're breaking down")
  expect(plain).toContain('WorkItem marker and action')
  expect(plain).toContain('Park a thread to defer its WorkItems')
  expect(plain).toContain('the Thread field shows its owner')
  expect(plain).toContain('parked: deliberately set aside')
  expect(plain).toContain('waiting: waiting for input, a decision, or an external event')
  for (const code of [32, 34, 33, 31, 90]) {
    expect(rendered).toContain(`\x1b[${code}m●\x1b[39m`)
  }
})

test('plain field guide identifies action colors without a theme and fits narrow widths', () => {
  for (const width of [2, 12, 35, 76]) {
    expectFits(renderTrackerGuide(width), width)
  }
  const plain = renderTrackerGuide(76)
  expect(plain).toContain('WorkItem marker and action')
  expect(plain).toContain('● success: ready')
  expect(plain).toContain('● warning: waiting')
  expect(plain).toContain('● error: blocked')
  expect(plain).toContain('● muted: parked')
})

test('all status markers and status cells share colors for all workItems', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: '018', title: 'Work', status: 'active' }],
    workItems: [
      { id: '001', thread: '018', title: 'Done', status: 'done' },
      { id: '002', thread: '018', title: 'Ready', status: 'ready' },
      { id: '003', thread: '018', title: 'Active', status: 'active' },
      { id: '004', thread: '018', title: 'Waiting', status: 'waiting' },
      { id: '005', thread: '018', title: 'Blocked', status: 'blocked' },
      { id: '006', thread: '018', title: 'Parked', status: 'parked' },
      { id: '007', thread: '018', title: 'Done again', status: 'done' },
      { id: '008', thread: '018', title: 'Ready again', status: 'ready' },
      { id: '009', thread: '018', title: 'Active again', status: 'active' },
      { id: '010', thread: '018', title: 'Waiting again', status: 'waiting' },
      { id: '011', thread: '018', title: 'Blocked again', status: 'blocked' },
      { id: '012', thread: '018', title: 'Parked again', status: 'parked' },
    ],
  })
  const rendered = renderStatusTable(statusReport(input, 'full'), 110, theme, false)
  for (
    const [code, marker, id, status] of [
      [32, '●', '001', 'done'],
      [32, '●', '002', 'ready'],
      [34, '●', '003', 'active'],
      [33, '●', '004', 'waiting'],
      [31, '●', '005', 'blocked'],
      [90, '●', '006', 'parked'],
      [32, '●', '007', 'done'],
      [32, '●', '008', 'ready'],
      [34, '●', '009', 'active'],
      [33, '●', '010', 'waiting'],
      [31, '●', '011', 'blocked'],
      [90, '●', '012', 'parked'],
    ] as const
  ) {
    const row = rendered.split('\n').find(line => line.includes(` ${id}`))!
    expect(row).toContain(`\x1b[${code}m${marker}\x1b[39m\x1b[37m ${id}`)
    expect(row).toContain(`\x1b[${code}m${status}`)
  }
})

test('guide status names and marker legend use matching theme colors', () => {
  const guide = renderTrackerGuide(110, theme)
  for (
    const [status, code] of [
      ['ready', 32],
      ['active', 34],
      ['waiting', 33],
      ['blocked', 31],
      ['parked', 90],
      ['done', 32],
    ] as const
  ) {
    expect(guide).toContain(`\x1b[${code}m${status}:`)
    expect(guide).toContain(`\x1b[${code}m●\x1b[39m ${status}`)
  }
  expect(guide).toContain('/tracker guide (alias: /tracker ?)')
  expect(renderTrackerGuide(110)).toContain('● success: done')
  expect(renderTrackerGuide(110)).toContain('● accent: active')
  expect(renderTrackerGuide(110)).not.toContain('no immediate action')
})

test('compact associates exact workItem and thread IDs without exposing worker references', () => {
  const input = parseSnapshot({
    version: 2,
    focus: null,
    returnTo: [],
    threads: [{ id: 'T-03', title: 'Work', status: 'active' }],
    workItems: [{
      id: '02',
      thread: 'T-03',
      title: 'WorkItem',
      status: 'active',
      worker: { delegationId: 'delegate-42', sessionId: '01234567-89ab-4cde-8fab-0123456789ab' },
    }],
  })
  const report = statusReport(input, 'full')
  for (const width of [35, 76]) {
    const compact = renderStatusTable(report, width, theme, false)
    const plain = stripTerminalSequences(compact)
    expectFits(compact, width)
    expect(plain).toContain('● 02')
    expect(plain).toContain('T-03')
    expect(plain).not.toContain('02-T-03')
    expect(plain).not.toContain('delegate-42')
    expect(plain).not.toContain('01234567-89ab-4cde-8fab-0123456789ab')
  }
  const full = stripTerminalSequences(renderStatusTable(report, 110, theme, true))
  expect(full).toContain('Worker / Delegation Id: delegate-42')
  expect(full).toContain('Worker / Session Id: 01234567-89ab-4cde-8fab-0123456789ab')
})

test('spotlight follows parent links, aligns next with child titles, and retains done ancestors', () => {
  const input = parseSnapshot({
    version: 2,
    focus: 'focus',
    returnTo: [],
    threads: [
      { id: 'root', title: 'Root', status: 'done' },
      { id: 'focus', parent: 'root', title: 'Focused', status: 'active', next: 'Continue here' },
      { id: 'child', parent: 'focus', title: 'Child', status: 'ready' },
      { id: 'other', raisedDuring: 'focus', title: 'Independent', status: 'parked' },
      { id: 'hidden', title: 'Finished', status: 'done' },
    ],
    workItems: [],
  })
  const rendered = renderStatusTable(statusReport(input, 'full'), 76, theme, false, new Map(), {
    hideDone: true,
  })
  const lines = stripTerminalSequences(rendered).split('\n')
  const top = lines.find(line => line.includes('Focused'))!
  const next = lines.find(line => line.includes('Continue here'))!
  const child = lines.find(line => line.includes('Child'))!
  expect(top).toContain('╭ ● Focused')
  expect(next.indexOf('Continue here')).toBe(child.indexOf('Child'))
  expect(lines.find(line => line.includes('Root'))).toBeDefined()
  expect(lines.find(line => line.includes('Independent'))).toMatch(/^◌ Independent/)
  expect(lines.some(line => line.includes('Finished'))).toBe(false)
  expect(lines).toContain('2/5 done')
  expect(rendered).toContain('\x1b[90mContinue here')
  expectFits(rendered, 76)
})

test('deep and narrow thread trees stay within width and retain escaped data', () => {
  const threads = Array.from({ length: 30 }, (_, i) => ({
    id: `t${i}`,
    ...(i ? { parent: `t${i - 1}` } : {}),
    title: i === 29 ? 'last\x1b[2J' : `thread ${i}`,
    status: 'active' as const,
    ...(i === 20 ? { next: 'next\nstep' } : {}),
  }))
  const input = parseSnapshot({ version: 2, focus: 't20', returnTo: [], threads, workItems: [] })
  for (const width of [1, 2, 8, 12, 20, 40, 76]) {
    const rendered = renderStatusTable(statusReport(input, 'full'), width, theme, false)
    expectFits(rendered, width)
    expect(rendered).not.toContain('\x1b[2J')
  }
  const plain = stripTerminalSequences(
    renderStatusTable(statusReport(input, 'full'), 200, theme, false),
  )
  expect(plain).toContain('last\\u{1B}[2J')
  expect(plain).toContain('next\\u{A}step')
})
