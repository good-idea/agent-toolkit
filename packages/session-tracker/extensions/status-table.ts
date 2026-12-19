import type { Theme } from '@earendil-works/pi-coding-agent'
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui'
import { type statusReport, waitingForHuman } from '../report.js'

type Report = ReturnType<typeof statusReport>
type Patch = Report['patches'][number]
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
  if (status === 'active') return 'accent'
  if (status === 'waiting') return 'warning'
  if (status === 'done') return 'success'
  if (status === 'blocked') return 'error'
  if (status === 'parked') return 'muted'
  return undefined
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
  heading('Threads and patches')
  add('Threads: an objective or line of work worth returning to.')
  add('Patches: a focused, independently reviewable unit within a thread.')
  add("If you're switching what you're working toward, it's probably a thread.", 'accent', true)
  add("If you're breaking down how to accomplish it, it's probably a patch.", 'accent', true)
  add('In a compact patch row, 001 / 018 means patch 001 belongs to thread 018.')
  heading('Status (threads and patches)')
  add('ready: ready to work', 'success')
  add('active: work in progress', 'accent')
  add('waiting: waiting for input, a decision, or an external event', 'warning')
  add('blocked: unable to proceed', 'error')
  add('parked: deliberately set aside', 'muted')
  add('done: work completed', 'success')
  add('Status is not approval. A human review mode alone is not a handoff or approval.')
  heading('go column: authorization and action')
  add('● authorized in the batch; ○ not authorized. Authorization is independent of color.')
  for (
    const [color, name, description] of [
      ['success', 'green', 'ready'],
      ['warning', 'yellow', 'waiting'],
      ['error', 'red', 'blocked'],
      ['text', 'neutral', 'no immediate action'],
    ] as const
  ) {
    const pair = theme ? theme.fg(color, '● ○') : '● ○'
    lines.push(...wrapped(`${pair} ${theme ? '' : `${name}: `}${description}`, width))
  }
  add(
    'Only authorized ready patches with completed prerequisites and no open or blocked handoff are actionable.',
  )
  heading('Commands')
  add('/tracker — compact status')
  add('/tracker status --full — full display details')
  add('/tracker --help — command help')
  return lines.join('\n')
}

type Column = { header: string; width: number; key: string }
type Row = { values: Record<string, string>; status: string; goColor?: Color }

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
  function draw(cells: string[], colors: (Color | undefined)[], header = false): void {
    const parts = columns.map((column, index) => wrapped(cells[index] ?? '', column.width))
    const height = Math.max(...parts.map(part => part.length))
    for (let i = 0; i < height; i++) {
      const rendered = columns.map((column, index) => {
        const text = parts[index][i] ?? ''
        const padded = text + ' '.repeat(Math.max(0, column.width - visibleWidth(text)))
        const styled = theme.fg(colors[index] ?? 'text', header ? theme.bold(padded) : padded)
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
      columns.map(column =>
        column.key === 'status'
          ? statusColor(row.status)
          : column.key === 'go'
          ? row.goColor
          : undefined
      ),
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
    tuicrPath: 'Tuicr path',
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

function section(
  lines: string[],
  title: string,
  rows: Row[],
  records: object[],
  width: number,
  theme: Theme,
  full: boolean,
): void {
  lines.push('')
  line(lines, title, width, theme, 'accent', true)
  if (!rows.length) {
    line(
      lines,
      title === 'Threads' ? 'No threads recorded.' : 'No patches in this view.',
      width,
      theme,
    )
    return
  }
  if (width >= (title === 'Patches' && !full ? 53 : title === 'Patches' ? 46 : 44)) {
    const patches = title === 'Patches'
    const extra = patches && full && width >= 100
    const idWidth = patches && !full ? 11 : 4
    const fixed = idWidth + 14 + (patches ? 2 : 0) + (extra ? 12 : 0)
    const count = 4 + (patches ? 1 : 0) + (extra ? 1 : 0)
    const remaining = width - (count * 3 + 1) - fixed
    const titleWidth = Math.floor(remaining / 2)
    const columns: Column[] = [
      { header: 'ID', key: 'id', width: idWidth },
      ...(patches ? [{ header: 'go', key: 'go', width: 2 }] : []),
      { header: 'Title', key: 'title', width: titleWidth },
      ...(extra ? [{ header: 'Thread', key: 'thread', width: 12 }] : []),
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Next', key: 'next', width: remaining - titleWidth },
    ]
    table(lines, columns, rows, theme)
  } else {
    for (const row of rows) {
      for (
        const key of title === 'Patches'
          ? ['id', 'go', 'title', 'status', 'next']
          : ['id', 'title', 'status', 'next']
      ) {
        line(
          lines,
          `${key}: ${row.values[key] || 'none'}`,
          width,
          theme,
          key === 'status' ? statusColor(row.status) : key === 'go' ? row.goColor : undefined,
        )
      }
    }
  }
  for (let i = 0; i < records.length; i++) {
    const record = records[i] as Record<string, unknown>
    const patch = title === 'Patches' ? record as Patch : undefined
    if (full) {
      const fields = Object.entries(record).filter(([key]) =>
        !['id', 'title', 'status', 'next', 'batchAuthorized', 'reviewMode'].includes(key)
      )
      if (patch || fields.length) {
        line(lines, `Details: ${safe(String(record.id))}`, width, theme, 'accent')
      }
      if (patch) {
        line(
          lines,
          `Batch: ${patch.batchAuthorized ? 'authorized' : 'not authorized'} · Review: ${
            patch.reviewMode ?? 'undecided'
          } · Waiting for human: ${waitingForHuman(patch) ? 'yes' : 'no'}`,
          width,
          theme,
        )
      }
      for (const [key, value] of fields) details(lines, value, fieldLabel(key), width, theme)
      if (patch && !patch.review) details(lines, 'none', 'Review preparation', width, theme)
      if (patch && !patch.dependsOn) details(lines, [], 'Prerequisites', width, theme)
    } else if (patch?.review?.state === 'blocked') {
      line(
        lines,
        `${safe(patch.id)} review blocked: ${safe(patch.review.reason)}${
          patch.review.humanAction ? `; human action: ${safe(patch.review.humanAction)}` : ''
        }`,
        width,
        theme,
        'warning',
      )
    } else if (patch?.review?.state === 'open') {
      line(
        lines,
        `${safe(patch.id)} review open: ${safe(patch.review.window)}; next: ${
          safe(patch.review.next)
        }`,
        width,
        theme,
        'warning',
      )
    }
    if (
      !full && typeof record.statusNote === 'string'
      && (record.status === 'blocked'
        || (patch && (waitingForHuman(patch) || patch.review?.state === 'blocked')))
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
): string {
  width = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1
  const lines: string[] = []
  const views: Record<Report['view'], string> = {
    full: 'All patches',
    batch: 'Batch',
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
  function toRows(records: (Report['threads'][number] | Patch)[]): Row[] {
    return records.map(record => ({
      status: record.status,
      goColor: colors.get(record.id),
      values: {
        id: safe('thread' in record && !full ? `${record.id} / ${record.thread}` : record.id),
        go: 'batchAuthorized' in record ? (record.batchAuthorized ? '●' : '○') : '',
        title: safe(record.title),
        status: safe(record.status),
        next: safe(record.next ?? ''),
        thread: 'thread' in record ? safe(record.thread) : '',
      },
    }))
  }
  section(lines, 'Threads', toRows(report.threads), report.threads, width, theme, full)
  section(lines, 'Patches', toRows(report.patches), report.patches, width, theme, full)
  return lines.join('\n')
}
