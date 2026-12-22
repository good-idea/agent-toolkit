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

export function waitingForHuman(workItem: Snapshot['workItems'][number]): boolean {
  if (workItem.status === 'waiting' && workItem.needsHuman) return true
  if (workItem.review?.state === 'open') return true
  if (workItem.review?.state === 'blocked') return Boolean(workItem.review.humanAction)
  return false
}

export function completedIds(snapshot: Snapshot): Set<string> {
  return new Set([
    ...snapshot.threads.filter(thread => thread.status === 'done').map(thread => thread.id),
    ...snapshot.workItems.filter(workItem =>
      workItem.status === 'done'
      && workItem.review?.state !== 'blocked' && workItem.review?.state !== 'open'
      && (workItem.review?.state !== 'superseded'
        || workItem.reviewMode === 'agent')
      && !(workItem.review?.state === 'completed'
        && workItem.review.outcome === 'changes-requested')
    )
      .map(workItem => workItem.id),
  ])
}

function ready(workItem: Snapshot['workItems'][number], complete: Set<string>): boolean {
  return workItem.review?.state !== 'open' && workItem.review?.state !== 'blocked'
    && workItem.status === 'ready'
    && (workItem.dependsOn ?? []).every(id => complete.has(id))
}

export function statusReport(snapshot: Snapshot, view: StatusView) {
  const complete = completedIds(snapshot)
  const workItems = snapshot.workItems.filter(workItem => {
    if (view === 'full') return true
    if (view === 'attention') return waitingForHuman(workItem)
    return snapshot.threads.find(thread => thread.id === workItem.thread)?.status !== 'parked'
      && ready(workItem, complete)
  })
  return {
    view,
    focus: snapshot.focus,
    returnTo: snapshot.returnTo,
    threads: snapshot.threads,
    workItems,
  }
}

/* Compute display readiness before filtering. */
export function statusDisplay(snapshot: Snapshot, view: StatusView) {
  const complete = completedIds(snapshot)
  const colors = new Map(snapshot.workItems.map(workItem => {
    const color = workItem.status !== 'ready'
      ? statusColors[workItem.status]
      : workItem.review?.state === 'blocked'
          || (workItem.dependsOn ?? []).some(id => !complete.has(id))
      ? statusColors.blocked
      : workItem.review?.state === 'open'
      ? statusColors.waiting
      : statusColors.ready
    return [workItem.id, color] as const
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
    '## WorkItems',
    '',
    '| ID | Title | Thread | Status | Planned review | Waiting for human | Review preparation | Prerequisites | Note | Next | Worker |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  )
  for (const workItem of report.workItems) {
    lines.push(row([
      workItem.id,
      workItem.title,
      workItem.thread,
      workItem.status,
      workItem.reviewMode ?? 'undecided',
      waitingForHuman(workItem) ? 'yes' : 'no',
      workItem.review
        ? `${workItem.review.state}: ${
          workItem.review.state === 'blocked'
            ? `${workItem.review.reason}${
              workItem.review.humanAction ? `; human action: ${workItem.review.humanAction}` : ''
            }`
            : workItem.review.state === 'completed'
            ? workItem.review.outcome
            : workItem.review.state === 'superseded'
            ? `previous ${workItem.review.previous.state} review`
            : `${workItem.review.window}${
              'lumiere' in workItem.review
                ? `; Lumiere ${workItem.review.lumiere.target} ${workItem.review.lumiere.windowId} ${workItem.review.lumiere.paneId}`
                : ''
            }`
        }; next: ${workItem.review.next}`
        : '',
      (workItem.dependsOn ?? []).join(', '),
      workItem.statusNote ?? '',
      workItem.next ?? '',
      workItem.worker ? `${workItem.worker.delegationId} / ${workItem.worker.sessionId}` : '',
    ]))
  }
  if (!report.workItems.length) lines.push('', 'No workItems in this view.')
  return `${lines.join('\n')}\n`
}
