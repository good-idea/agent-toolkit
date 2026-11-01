import { truncateToWidth, visibleWidth } from '@earendil-works/pi-tui'
import type { CollectionEntry } from '../core/collect.ts'
import { formatCount, formatMoney, formatPercent, formatReset } from '../core/format.ts'
import type { ProviderUsage, UsageWindow } from '../core/types.ts'

/** Only the theme surface this renderer needs. */
export interface ThemeLike {
  fg(color: string, text: string): string
  bold(text: string): string
}

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

/** Content rows, resolved into bordered lines by `frame()`. */
type Row = { kind: 'text'; text: string } | { kind: 'separator' } | { kind: 'blank' }

function severityColor(percent: number): string {
  if (percent >= 90) return 'error'
  if (percent >= 70) return 'warning'
  return 'success'
}

function bar(percent: number, width: number, theme: ThemeLike): string {
  const clamped = Math.max(0, Math.min(100, percent))
  const filled = Math.min(width, Math.max(clamped > 0 ? 1 : 0, Math.round((clamped / 100) * width)))
  return theme.fg(severityColor(clamped), '█'.repeat(filled))
    + theme.fg('dim', '░'.repeat(width - filled))
}

function pad(text: string, width: number): string {
  const short = width - visibleWidth(text)
  return short > 0 ? text + ' '.repeat(short) : text
}

function windowValue(window: UsageWindow): string {
  if (typeof window.percent === 'number') return formatPercent(window.percent)
  if (typeof window.used === 'number') {
    const used = window.unit === 'usd' ? formatMoney(window.used) : formatCount(window.used)
    if (typeof window.limit === 'number') {
      const limit = window.unit === 'usd' ? formatMoney(window.limit) : formatCount(window.limit)
      return `${used} / ${limit}`
    }
    return used
  }
  return '—'
}

function balanceText(usage: ProviderUsage): string | undefined {
  const balance = usage.balance
  if (!balance) return undefined
  const currency = balance.currency ?? 'USD'
  const parts: string[] = []
  if (typeof balance.remaining === 'number') {
    parts.push(`${formatMoney(balance.remaining, currency)} remaining`)
  }
  if (typeof balance.used === 'number') {
    parts.push(
      typeof balance.limit === 'number'
        ? `${formatMoney(balance.used, currency)} of ${formatMoney(balance.limit, currency)} used`
        : `${formatMoney(balance.used, currency)} used`,
    )
  }
  if (balance.note) parts.push(balance.note)
  if (parts.length === 0) return undefined
  return `${balance.label ?? 'Balance'}: ${parts.join(' · ')}`
}

function statusGlyph(usage: ProviderUsage, theme: ThemeLike): string {
  switch (usage.status) {
    case 'ok':
      return theme.fg('success', '●')
    case 'error':
      return theme.fg('error', '▲')
    case 'unauthenticated':
      return theme.fg('warning', '▲')
    default:
      return theme.fg('dim', '○')
  }
}

/** Wrap content rows in a rounded border, with a title and a footer hint. */
function frame(
  rows: Row[],
  width: number,
  theme: ThemeLike,
  title: string,
  hint: string,
): string[] {
  const border = (text: string) => theme.fg('border', text)
  const inner = Math.max(4, width - 4) // 2 border columns + 1 padding column per side
  const rule = width - 2

  const label = ` ${title} `
  const topFill = Math.max(0, rule - 1 - visibleWidth(label))
  const hintLabel = ` ${hint} `
  const bottomFill = Math.max(0, rule - 1 - visibleWidth(hintLabel))

  const lines: string[] = []
  lines.push(
    border('╭─') + theme.fg('accent', theme.bold(label)) + border('─'.repeat(topFill))
      + border('╮'),
  )

  for (const row of rows) {
    if (row.kind === 'separator') {
      lines.push(border(`├${'─'.repeat(rule)}┤`))
      continue
    }
    const text = row.kind === 'blank' ? '' : truncateToWidth(row.text, inner, '…')
    lines.push(`${border('│')} ${pad(text, inner)} ${border('│')}`)
  }

  lines.push(
    border('╰─') + theme.fg('dim', hintLabel) + border('─'.repeat(bottomFill)) + border('╯'),
  )
  return lines
}

export interface RenderOptions {
  entries: CollectionEntry[]
  theme: ThemeLike
  width: number
  frame: number
  now: number
  finished: boolean
}

export function renderPanel(options: RenderOptions): string[] {
  const { entries, theme, now, finished } = options
  const width = Math.max(28, options.width)
  const inner = Math.max(4, width - 4)
  const rows: Row[] = []
  const push = (text: string) => rows.push({ kind: 'text', text })

  const pending = entries.filter((entry) => entry.state === 'pending').length
  const spinner = SPINNER[options.frame % SPINNER.length] as string
  const title = 'Provider usage'
  const hint = finished ? 'esc close' : `${spinner} fetching · esc close`

  if (entries.length === 0) {
    push(theme.fg('warning', 'No authorized providers found.'))
    push(theme.fg('dim', 'Run /login to add one.'))
    return frame(rows, width, theme, title, hint)
  }

  push(
    theme.fg('muted', `${entries.length} authorized provider${entries.length === 1 ? '' : 's'}`)
      + (pending > 0 ? theme.fg('dim', ` · ${pending} loading`) : ''),
  )
  rows.push({ kind: 'separator' })

  // One shared label column so bars line up across providers.
  const labelWidth = Math.min(
    26,
    Math.max(
      12,
      ...entries.flatMap((entry) =>
        entry.state === 'done'
          ? (entry.usage.windows ?? []).map((window) => window.label.length)
          : [0]
      ),
    ),
  )
  const barWidth = Math.max(8, Math.min(24, inner - labelWidth - 24))

  entries.forEach((entry, index) => {
    if (index > 0) rows.push({ kind: 'blank' })

    if (entry.state === 'pending') {
      push(
        `${theme.fg('accent', spinner)} ${theme.bold(entry.label)}  ${theme.fg('dim', 'loading…')}`,
      )
      return
    }

    const usage = entry.usage
    const meta = [usage.plan, usage.account].filter(Boolean).join(' · ')
    push(
      `${statusGlyph(usage, theme)} ${theme.bold(usage.label)}${
        meta ? theme.fg('muted', `  ${meta}`) : ''
      }`,
    )

    for (const window of usage.windows ?? []) {
      const label = theme.fg('muted', pad(window.label, labelWidth))
      const gauge = typeof window.percent === 'number'
        ? `${bar(window.percent, barWidth, theme)} `
        : ''
      const value = pad(windowValue(window), 6)
      const tail = [formatReset(window.resetsAt, now), window.note].filter(Boolean).join(' · ')
      push(`  ${label} ${gauge}${value}${tail ? theme.fg('dim', `  ${tail}`) : ''}`)
    }

    const balance = balanceText(usage)
    if (balance) push(`  ${theme.fg('text', balance)}`)

    if (usage.status === 'error') push(`  ${theme.fg('error', usage.error ?? 'Unknown error')}`)
    if (usage.status === 'unsupported' && !(usage.notes ?? []).length) {
      push(`  ${theme.fg('dim', 'No usage API available.')}`)
    }
    for (const note of usage.notes ?? []) push(`  ${theme.fg('dim', note)}`)
    if (usage.fallbackUrl && usage.status !== 'ok') {
      push(`  ${theme.fg('dim', 'check: ')}${theme.fg('mdLinkUrl', usage.fallbackUrl)}`)
    }
  })

  return frame(rows, width, theme, title, hint)
}
