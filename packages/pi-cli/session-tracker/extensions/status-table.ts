import type { Theme } from '@earendil-works/pi-coding-agent'
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui'
import { statusColors, type statusReport, waitingForHuman } from '@good-idea/session-tracker'

type Report = ReturnType<typeof statusReport>
type WorkItem = Report['workItems'][number]
type Thread = Report['threads'][number]
type Color = 'accent' | 'warning' | 'success' | 'error' | 'muted' | 'text'

/* Treat every control character as data, never as terminal instructions. */
function safe(value: string): string {
  return Array.from(value, char => {
    if (/[\p{C}\p{Zl}\p{Zp}]/u.test(char)) {
      return `\\u{${char.codePointAt(0)!.toString(16).toUpperCase()}}`
    }
    return char
  }).join('')
}

function statusColor(status: string): Color | undefined {
  return statusColors[status as keyof typeof statusColors]
}

function wrapped(text: string, width: number): string[] {
  if (width < 1) return ['']
  return wrapTextWithAnsi(text || ' ', width).map(line => truncateToWidth(line, width, ''))
}

function line(
  lines: string[],
  text: string,
  width: number,
  theme: Theme,
  color?: Color,
  bold = false,
): void {
  for (const part of wrapped(text, width)) {
    lines.push(theme.fg(color ?? 'text', bold ? theme.bold(part) : part))
  }
}

/* The guide is independent of tracker state and also works without a TUI theme. */
export function renderTrackerGuide(width: number, theme?: Theme): string {
  width = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1
  const lines: string[] = []
  function add(text: string, color: Color = 'text', bold = false): void {
    for (const part of wrapped(text, width)) {
      lines.push(theme ? theme.fg(color, bold ? theme.bold(part) : part) : part)
    }
  }
  function heading(text: string): void {
    lines.push('')
    add(text, 'accent', true)
  }
  add('Session tracker field guide', 'accent', true)
  heading('Threads and WorkItems')
  add('Threads: an objective or line of work worth returning to.')
  add('WorkItems: a focused, independently reviewable unit within a thread.')
  add("If you're switching what you're working toward, it's probably a thread.", 'accent', true)
  add("If you're breaking down how to accomplish it, it's probably a WorkItem.", 'accent', true)
  add('Threads form a tree by parent; the focused thread is outlined and shows its next action.')
  add('In a WorkItem row, ● marks the WorkItem ID; the Thread field shows its owner.')
  heading('Status (threads and WorkItems)')
  const statuses = [
    ['ready', 'ready to work'],
    ['active', 'work in progress'],
    ['waiting', 'waiting for input, a decision, or an external event'],
    ['blocked', 'unable to proceed'],
    ['parked', 'deliberately set aside'],
    ['done', 'work completed'],
  ] as const
  for (const [status, description] of statuses) {
    add(`${status}: ${description}`, statusColors[status])
  }
  add('Status is not approval. A human review mode alone is not a handoff or approval.')
  heading('WorkItem marker and action')
  add('● marks each WorkItem; its color reflects status and readiness.')
  for (const [status] of statuses) {
    const color = statusColors[status]
    const marker = theme ? theme.fg(color, '●') : '●'
    lines.push(...wrapped(`${marker} ${theme ? '' : `${color}: `}${status}`, width))
  }
  add(
    'Ready WorkItems: incomplete prerequisites or a blocked handoff are error; an open review is warning.',
  )
  add(
    'Ready WorkItems are actionable when prerequisites are complete and no handoff is open or blocked.',
  )
  add('Park a thread to defer its WorkItems; ready WorkItems in parked threads are not actionable.')
  add('The footer counts WorkItems by status; only active blinks, and ✓ marks done.')
  heading('Commands')
  add('/tracker — compact status')
  add('/tracker guide (alias: /tracker ?) — field guide')
  add('/tracker guidance — active guidance and pending count')
  add('/tracker guidance add <text> — record session guidance')
  add('/tracker guidance review [id] — discuss pending or mark one reviewed')
  add('/tracker workspace — live workspace agents and worktrees')
  add('/tracker full — include completed items')
  add('/tracker status --full — full display details')
  add('/tracker open <work-item-id> [worker|review] — navigate to a recorded target')
  add('/tracker nudge on|off|status — idle reminders for this session')
  add('/tracker --help — command help')
  return lines.join('\n')
}

type Column = { header: string; width: number; key: string }
type Row = { values: Record<string, string>; status: string; workItem: boolean }

function table(lines: string[], columns: Column[], rows: Row[], theme: Theme): void {
  const border = theme.fg('muted', '│')
  function rule(left: string, middle: string, right: string): void {
    lines.push(
      theme.fg(
        'muted',
        left + columns.map(column => '─'.repeat(column.width + 2)).join(middle) + right,
      ),
    )
  }
  function draw(
    cells: string[],
    colors: (Color | undefined)[],
    header = false,
    workItem = false,
  ): void {
    const parts = columns.map((column, index) => wrapped(cells[index] ?? '', column.width))
    const height = Math.max(...parts.map(part => part.length))
    for (let i = 0; i < height; i++) {
      const rendered = columns.map((column, index) => {
        const text = parts[index][i] ?? ''
        const padded = text + ' '.repeat(Math.max(0, column.width - visibleWidth(text)))
        const styled = !header && workItem && column.key === 'id'
          ? padded
          : theme.fg(colors[index] ?? 'text', header ? theme.bold(padded) : padded)
        return ` ${styled} `
      })
      lines.push(`${border}${rendered.join(border)}${border}`)
    }
  }
  rule('┌', '┬', '┐')
  draw(columns.map(column => column.header), columns.map(() => 'accent'), true)
  for (const row of rows) {
    rule('├', '┼', '┤')
    draw(
      columns.map(column => row.values[column.key] ?? ''),
      columns.map(column => column.key === 'status' ? statusColor(row.status) : undefined),
      false,
      row.workItem,
    )
  }
  rule('└', '┴', '┘')
}

function fieldLabel(key: string): string {
  const labels: Record<string, string> = {
    statusNote: 'Note',
    dependsOn: 'Prerequisites',
    raisedDuring: 'Raised during',
    review: 'Review preparation',
    reviewMode: 'Planned review',
    humanAction: 'Human action',
    handoffId: 'Handoff ID',
    standalone: 'Standalone',
  }
  return labels[key]
    ?? key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase())
}

/* Full details are rendered separately, so narrow screens never crush fields. */
function details(
  lines: string[],
  value: unknown,
  label: string,
  width: number,
  theme: Theme,
): void {
  if (value === undefined || value === null) return
  if (Array.isArray(value)) {
    line(
      lines,
      `${label}: ${value.length ? value.map(item => safe(String(item))).join(', ') : 'none'}`,
      width,
      theme,
    )
  } else if (typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      details(lines, child, `${label} / ${fieldLabel(key)}`, width, theme)
    }
  } else {
    line(lines, `${label}: ${safe(String(value))}`, width, theme)
  }
}

const threadMarks: Record<Thread['status'], string> = {
  ready: '○',
  active: '●',
  waiting: '◷',
  blocked: '×',
  parked: '◌',
  done: '✓',
}

/* Keep ancestors of visible work, even when those ancestors are completed. */
function visibleThreads(records: Thread[], hideDone: boolean): Thread[] {
  if (!hideDone) return records
  const byId = new Map(records.map(record => [record.id, record]))
  const keep = new Set(records.filter(record => record.status !== 'done').map(record => record.id))
  for (const id of [...keep]) {
    let parent = byId.get(id)?.parent
    const visited = new Set<string>()
    while (parent && !visited.has(parent)) {
      visited.add(parent)
      const ancestor = byId.get(parent)
      if (!ancestor) break
      keep.add(parent)
      parent = ancestor.parent
    }
  }
  return records.filter(record => keep.has(record.id))
}

function threadTree(
  records: Thread[],
  focus: string | null,
  width: number,
  theme: Theme,
  full: boolean,
  blockers?: ReadonlyMap<string, string[]>,
): string[] {
  const byId = new Map(records.map(record => [record.id, record]))
  const children = new Map<string, Thread[]>()
  for (const record of records) {
    if (record.parent && byId.has(record.parent)) {
      const siblings = children.get(record.parent) ?? []
      siblings.push(record)
      children.set(record.parent, siblings)
    }
  }
  const seen = new Set<string>()
  const muted = (text: string) => theme.fg('muted', text)
  const accent = (text: string) => theme.fg('accent', text)
  function branch(record: Thread, space: number): string[] {
    if (seen.has(record.id)) return []
    seen.add(record.id)
    const descendants = (children.get(record.id) ?? []).filter(child => !seen.has(child.id))
    const current = record.id === focus
    const card = current && space > 12
    const inner = space - (card ? 4 : 0)
    const marker = theme.fg(statusColors[record.status], threadMarks[record.status])
    const text = full ? `${safe(record.id)} ${safe(record.title)}` : safe(record.title)
    const title = current
      ? accent(theme.bold(text))
      : record.status === 'done'
      ? muted(text)
      : theme.fg('text', text)
    const blockedBy = record.status === 'blocked' ? blockers?.get(record.id) : undefined
    const suffix = blockedBy?.length ? ` (${blockedBy.map(safe).join(', ')})` : ''
    const rows = wrapped(`${marker} ${title}${suffix}`, inner)
    if (current && record.next) {
      const indent = descendants.length ? 5 : 2
      const prefix = inner > indent ? muted(`│${' '.repeat(indent - 1)}`) : ''
      const available = inner - visibleWidth(prefix)
      rows.push(...wrapped(safe(record.next), available).map(part => prefix + muted(part)))
    }
    descendants.forEach((child, index) => {
      const last = index === descendants.length - 1
      // At extreme depths, stop adding indentation rather than exceeding the width.
      const nested = inner > 6
      const head = nested ? muted(last ? '└─ ' : '├─ ') : ''
      const tail = nested ? muted(last ? '   ' : '│  ') : ''
      branch(child, inner - (nested ? 3 : 0)).forEach((row, i) => {
        rows.push((i ? tail : head) + row)
      })
    })
    if (!card) return rows
    const [heading = '', ...body] = rows
    return [
      accent('╭ ') + heading
      + accent(` ${'─'.repeat(Math.max(0, inner - visibleWidth(heading)))}╮`),
      ...body.map(row =>
        accent('│ ') + row + ' '.repeat(Math.max(0, inner - visibleWidth(row))) + accent(' │')
      ),
      accent(`╰${'─'.repeat(space - 2)}╯`),
    ]
  }
  const roots = records.filter(record => !record.parent || !byId.has(record.parent))
  // Defensive fallback for malformed cyclic input: display every record once.
  return [...roots, ...records].flatMap(record => branch(record, width))
}

function section(
  lines: string[],
  title: string,
  rows: Row[],
  records: object[],
  width: number,
  theme: Theme,
  full: boolean,
  threadOptions?: { focus: string | null; blockers?: ReadonlyMap<string, string[]> },
): void {
  lines.push('')
  line(lines, title, width, theme, 'accent', true)
  if (!rows.length) {
    line(
      lines,
      title === 'Threads' ? 'No threads recorded.' : 'No WorkItems in this view.',
      width,
      theme,
    )
    return
  }
  const workItems = title === 'WorkItems'
  const idWidth = workItems ? Math.max(4, ...rows.map(row => visibleWidth(row.values.id))) : 4
  const threadWidth = workItems
    ? Math.max(6, ...rows.map(row => visibleWidth(row.values.thread)))
    : 0
  const count = workItems ? 5 : 4
  if (threadOptions) {
    lines.push(
      ...threadTree(
        records as Thread[],
        threadOptions.focus,
        width,
        theme,
        full,
        threadOptions.blockers,
      ),
    )
  } else if (width >= Math.max(44, idWidth + threadWidth + (workItems ? 40 : 35))) {
    const fixed = idWidth + threadWidth + 14
    const remaining = width - (count * 3 + 1) - fixed
    const titleWidth = Math.floor(remaining / 2)
    const columns: Column[] = [
      { header: 'ID', key: 'id', width: idWidth },
      ...(workItems ? [{ header: 'Thread', key: 'thread', width: threadWidth }] : []),
      { header: 'Title', key: 'title', width: titleWidth },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Next', key: 'next', width: remaining - titleWidth },
    ]
    table(lines, columns, rows, theme)
  } else {
    for (const row of rows) {
      for (
        const key of workItems
          ? ['id', 'thread', 'title', 'status', 'next']
          : ['id', 'title', 'status', 'next']
      ) {
        if (key === 'id' && title === 'WorkItems') {
          lines.push(...wrapped(`${theme.fg('text', 'id: ')}${row.values.id}`, width))
        } else {
          line(
            lines,
            `${key}: ${row.values[key] || 'none'}`,
            width,
            theme,
            key === 'status' ? statusColor(row.status) : undefined,
          )
        }
      }
    }
  }
  for (let i = 0; i < records.length; i++) {
    const record = records[i] as Record<string, unknown>
    const workItem = title === 'WorkItems' ? record as WorkItem : undefined
    if (full) {
      const fields = Object.entries(record).filter(([key]) =>
        !['id', 'title', 'status', 'next', 'reviewMode'].includes(key)
      )
      if (workItem || fields.length || record.next !== undefined) {
        line(lines, `Details: ${safe(String(record.id))}`, width, theme, 'accent')
      }
      if (workItem) {
        line(
          lines,
          `Review: ${workItem.reviewMode ?? 'undecided'} · Waiting for human: ${
            waitingForHuman(workItem) ? 'yes' : 'no'
          }`,
          width,
          theme,
        )
      }
      if (!workItem && record.next !== undefined) details(lines, record.next, 'Next', width, theme)
      for (const [key, value] of fields) details(lines, value, fieldLabel(key), width, theme)
      if (workItem && !workItem.review) details(lines, 'none', 'Review preparation', width, theme)
      if (workItem && !workItem.dependsOn) details(lines, [], 'Prerequisites', width, theme)
    } else if (workItem?.review?.state === 'blocked') {
      line(
        lines,
        `${safe(workItem.id)} review blocked: ${safe(workItem.review.reason)}${
          workItem.review.humanAction ? `; human action: ${safe(workItem.review.humanAction)}` : ''
        }`,
        width,
        theme,
        'warning',
      )
    } else if (workItem?.review?.state === 'open') {
      line(
        lines,
        `${safe(workItem.id)} review open: ${safe(workItem.review.window)}; next: ${
          safe(workItem.review.next)
        }`,
        width,
        theme,
        'warning',
      )
    }
    if (
      !full && typeof record.statusNote === 'string'
      && (record.status === 'blocked'
        || (workItem && (waitingForHuman(workItem) || workItem.review?.state === 'blocked')))
    ) {
      line(
        lines,
        `${safe(String(record.id))} note: ${safe(record.statusNote)}`,
        width,
        theme,
        'warning',
      )
    }
  }
}

export function renderStatusTable(
  report: Report,
  width: number,
  theme: Theme,
  full: boolean,
  colors: ReadonlyMap<string, Color> = new Map(),
  options: { hideDone?: boolean; blockers?: ReadonlyMap<string, string[]> } = {},
): string {
  width = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1
  const lines: string[] = []
  const views: Record<Report['view'], string> = {
    full: 'All WorkItems',
    actionable: 'Actionable',
    attention: 'Human attention',
  }
  line(lines, `Session status · ${views[report.view]}`, width, theme, 'accent', true)
  line(lines, 'Recorded state only; not live verification or permission to merge.', width, theme)
  line(lines, `Focus: ${report.focus ? safe(report.focus) : 'none'}`, width, theme)
  line(
    lines,
    `Return trail: ${report.returnTo.length ? report.returnTo.map(safe).join(', ') : 'none'}`,
    width,
    theme,
  )
  function toRows(records: (Report['threads'][number] | WorkItem)[]): Row[] {
    return records.map(record => ({
      status: record.status,
      workItem: 'thread' in record,
      values: {
        id: 'thread' in record
          ? theme.fg(
            colors.get(record.id) ?? statusColors[record.status],
            '●',
          )
            + theme.fg('text', ` ${safe(record.id)}`)
          : safe(record.id),
        thread: 'thread' in record ? safe(record.thread) : '',
        title: safe(record.title),
        status: safe(
          record.status + (record.status === 'blocked' && options.blockers?.get(record.id)?.length
            ? ` (${options.blockers.get(record.id)!.join(', ')})`
            : ''),
        ),
        next: safe(record.next ?? ''),
      },
    }))
  }
  for (
    const [title, records] of [['Threads', report.threads], [
      'WorkItems',
      report.workItems,
    ]] as const
  ) {
    const visible = title === 'Threads'
      ? visibleThreads(records as Thread[], !!options.hideDone)
      : options.hideDone
      ? records.filter(record => record.status !== 'done')
      : records
    section(
      lines,
      title,
      toRows(visible),
      visible,
      width,
      theme,
      full,
      title === 'Threads' ? { focus: report.focus, blockers: options.blockers } : undefined,
    )
    if (options.hideDone) {
      line(
        lines,
        `${records.filter(record => record.status === 'done').length}/${records.length} done`,
        width,
        theme,
      )
    }
  }
  return lines.join('\n')
}
