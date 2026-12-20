import type { Snapshot } from './model.js'

export type StatusView = 'full' | 'actionable' | 'attention'

export const statusColors = {
  ready: 'success',
  active: 'accent',
  waiting: 'warning',
  blocked: 'error',
  parked: 'muted',
  done: 'success',
} as const

export function waitingForHuman(patch: Snapshot['patches'][number]): boolean {
  if (patch.status === 'waiting' && patch.needsHuman) return true
  if (patch.review?.state === 'open') return true
  if (patch.review?.state === 'blocked') return Boolean(patch.review.humanAction)
  return false
}

export function completedIds(snapshot: Snapshot): Set<string> {
  return new Set([
    ...snapshot.threads.filter(thread => thread.status === 'done').map(thread => thread.id),
    ...snapshot.patches.filter(patch =>
      patch.status === 'done'
      && patch.review?.state !== 'blocked' && patch.review?.state !== 'open'
      && (patch.review?.state !== 'superseded'
        || patch.reviewMode === 'agent')
      && !(patch.review?.state === 'completed' && patch.review.outcome === 'changes-requested')
    )
      .map(patch => patch.id),
  ])
}

function ready(patch: Snapshot['patches'][number], complete: Set<string>): boolean {
  return patch.review?.state !== 'open' && patch.review?.state !== 'blocked'
    && patch.status === 'ready'
    && (patch.dependsOn ?? []).every(id => complete.has(id))
}

export function statusReport(snapshot: Snapshot, view: StatusView) {
  const complete = completedIds(snapshot)
  const patches = snapshot.patches.filter(patch => {
    if (view === 'full') return true
    if (view === 'attention') return waitingForHuman(patch)
    return snapshot.threads.find(thread => thread.id === patch.thread)?.status !== 'parked'
      && ready(patch, complete)
  })
  return {
    view,
    focus: snapshot.focus,
    returnTo: snapshot.returnTo,
    threads: snapshot.threads,
    patches,
  }
}

/* Compute display readiness before filtering. */
export function statusDisplay(snapshot: Snapshot, view: StatusView) {
  const complete = completedIds(snapshot)
  const colors = new Map(snapshot.patches.map(patch => {
    const color = patch.status !== 'ready'
      ? statusColors[patch.status]
      : patch.review?.state === 'blocked'
          || (patch.dependsOn ?? []).some(id => !complete.has(id))
      ? statusColors.blocked
      : patch.review?.state === 'open'
      ? statusColors.waiting
      : statusColors.ready
    return [patch.id, color] as const
  }))
  return { report: statusReport(snapshot, view), colors }
}

// Escape syntax before Markdown parses it, including GFM table and autolink syntax.
// Controls are shown as explicit Unicode escapes rather than passed to the renderer.
function data(value: string): string {
  const chars = Array.from(value)
  return chars.map((char, index) => {
    if (char === '\n') return '<br>'
    const code = char.codePointAt(0)!
    if (/[\p{C}\p{Zl}\p{Zp}]/u.test(char)) {
      return `&#92;u{${code.toString(16).toUpperCase()}}`
    }
    if (
      char === '.' && chars.slice(Math.max(0, index - 3), index).join('').toLowerCase() === 'www'
    ) {
      return '&#46;'
    }
    if ('\\`*_{}[]<>#!|~&:@'.includes(char)) return `&#${code};`
    return char
  }).join('')
}

function row(cells: string[]): string {
  return `| ${cells.map(data).join(' | ')} |`
}

export function statusMarkdown(report: ReturnType<typeof statusReport>): string {
  const lines = [
    '# Session status',
    '',
    `View: ${report.view}`,
    '',
    'Recorded state only; not live verification or permission to merge.',
    '',
    `Focus: ${report.focus ? data(report.focus) : 'none'}`,
    `Return trail: ${report.returnTo.length ? report.returnTo.map(data).join(', ') : 'none'}`,
    '',
    '## Threads',
    '',
    '| ID | Title | Status | Note | Next |',
    '| --- | --- | --- | --- | --- |',
  ]
  for (const thread of report.threads) {
    lines.push(
      row([thread.id, thread.title, thread.status, thread.statusNote ?? '', thread.next ?? '']),
    )
  }
  if (!report.threads.length) lines.push('', 'No threads recorded.')
  lines.push(
    '',
    '## Patches',
    '',
    '| ID | Title | Thread | Status | Planned review | Waiting for human | Review preparation | Prerequisites | Note | Next | Worker |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  )
  for (const patch of report.patches) {
    lines.push(row([
      patch.id,
      patch.title,
      patch.thread,
      patch.status,
      patch.reviewMode ?? 'undecided',
      waitingForHuman(patch) ? 'yes' : 'no',
      patch.review
        ? `${patch.review.state}: ${
          patch.review.state === 'blocked'
            ? `${patch.review.reason}${
              patch.review.humanAction ? `; human action: ${patch.review.humanAction}` : ''
            }`
            : patch.review.state === 'completed'
            ? patch.review.outcome
            : patch.review.state === 'superseded'
            ? `previous ${patch.review.previous.state} review`
            : `${patch.review.window}${
              'lumiere' in patch.review
                ? `; Lumiere ${patch.review.lumiere.target} ${patch.review.lumiere.windowId} ${patch.review.lumiere.paneId}`
                : ''
            }`
        }; next: ${patch.review.next}`
        : '',
      (patch.dependsOn ?? []).join(', '),
      patch.statusNote ?? '',
      patch.next ?? '',
      patch.worker ? `${patch.worker.delegationId} / ${patch.worker.sessionId}` : '',
    ]))
  }
  if (!report.patches.length) lines.push('', 'No patches in this view.')
  return `${lines.join('\n')}\n`
}
