import type { Snapshot } from './model.js'

export type StatusView = 'full' | 'batch' | 'actionable' | 'attention'

export function waitingForHuman(patch: Snapshot['patches'][number]): boolean {
  if (patch.status === 'needs-feedback') return true
  if (patch.review?.state === 'open') return true
  if (patch.review?.state === 'blocked') return Boolean(patch.review.humanAction)
  return patch.status === 'human-review'
}

function completedIds(snapshot: Snapshot): Set<string> {
  return new Set([
    ...snapshot.threads.filter(thread => thread.status === 'done').map(thread => thread.id),
    ...snapshot.patches.filter(patch =>
      (patch.status === 'approved' || patch.status === 'agent-reviewed')
      && patch.review?.state !== 'blocked' && patch.review?.state !== 'open'
      && (patch.review?.state !== 'superseded'
        || (patch.reviewMode === 'agent' && patch.status === 'agent-reviewed'))
      && !(patch.review?.state === 'completed' && patch.review.outcome === 'changes-requested')
    )
      .map(patch => patch.id),
  ])
}

function ready(patch: Snapshot['patches'][number], complete: Set<string>): boolean {
  return patch.review?.state !== 'open' && patch.review?.state !== 'blocked'
    && (patch.status === 'ready' || patch.status === 'needs-review'
      || (patch.status === 'agent-reviewed' && patch.review?.state === 'completed'
        && patch.review.outcome === 'changes-requested'))
    && (patch.dependsOn ?? []).every(id => complete.has(id))
}

export function statusReport(snapshot: Snapshot, view: StatusView) {
  const authorized = new Set(snapshot.batch?.approved ?? [])
  const complete = completedIds(snapshot)
  const patches = snapshot.patches.filter(patch => {
    if (view === 'full') return true
    if (view === 'attention') return waitingForHuman(patch)
    if (!authorized.has(patch.id)) return false
    if (view === 'batch') return true
    return ready(patch, complete)
  }).map(patch => ({ ...patch, batchAuthorized: authorized.has(patch.id) }))
  return {
    view,
    focus: snapshot.focus,
    returnTo: snapshot.returnTo,
    threads: snapshot.threads,
    patches,
  }
}

/* Compute display readiness before filtering, independently of batch permission. */
export function statusDisplay(snapshot: Snapshot, view: StatusView) {
  const complete = completedIds(snapshot)
  const colors = new Map(snapshot.patches.map(patch => {
    const color = waitingForHuman(patch)
      ? 'warning'
      : patch.status === 'blocked' || patch.review?.state === 'blocked'
          || (patch.dependsOn ?? []).some(id => !complete.has(id))
      ? 'error'
      : ready(patch, complete)
      ? 'success'
      : 'text'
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
    '| ID | Title | Thread | Status | Batch authorization | Planned review | Waiting for human | Review preparation | Prerequisites | Note | Next |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  )
  for (const patch of report.patches) {
    lines.push(row([
      patch.id,
      patch.title,
      patch.thread,
      patch.status,
      patch.batchAuthorized ? 'authorized' : 'not authorized',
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
            : patch.review.window
        }; next: ${patch.review.next}`
        : '',
      (patch.dependsOn ?? []).join(', '),
      patch.statusNote ?? '',
      patch.next ?? '',
    ]))
  }
  if (!report.patches.length) lines.push('', 'No patches in this view.')
  return `${lines.join('\n')}\n`
}
