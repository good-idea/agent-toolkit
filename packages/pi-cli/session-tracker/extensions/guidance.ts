import { wrapTextWithAnsi } from '@earendil-works/pi-tui'
import type { Snapshot } from '@good-idea/session-tracker'

/** Render untrusted saved text without terminal control sequences. */
function safe(value: string): string {
  return Array.from(value, char =>
    /[\p{C}\p{Zl}\p{Zp}]/u.test(char)
      ? `\\u{${char.codePointAt(0)!.toString(16).toUpperCase()}}`
      : char).join('')
}

export function renderGuidance(
  snapshot: Snapshot,
  width: number,
  mode: 'compact' | 'active' | 'pending',
): string {
  const active = (snapshot.guidance ?? []).filter(item => item.status === 'active')
  if (!active.length && mode === 'compact') return ''
  const pending = active.filter(item => !item.reviewed)
  const entries = (mode === 'pending' ? pending : active).slice().reverse()
  const maximum = mode === 'compact' ? 3 : 50
  const lines = [`Guidance: ${active.length} active; ${pending.length} unreviewed`]
  for (const item of entries.slice(0, maximum)) {
    lines.push(
      `${safe(item.id)} [${safe(item.scope)}${item.reviewed ? '; reviewed' : '; unreviewed'}] ${
        safe(item.text)
      }`,
    )
  }
  if (!entries.length) {
    lines.push(mode === 'pending' ? 'No guidance awaiting review.' : 'No active guidance.')
  }
  if (entries.length > maximum) {
    lines.push(
      `… ${
        entries.length - maximum
      } more; use tracker_guidance list or session-tracker guidance-list.`,
    )
  }
  if (mode === 'pending' && pending.length) {
    lines.push('Discuss these entries; mark one reviewed with /tracker guidance review <id>.')
  }
  if (mode === 'compact') lines.push('Use /tracker guidance to view active guidance.')
  return lines.flatMap(line => wrapTextWithAnsi(line, Math.max(1, width))).join('\n')
}
