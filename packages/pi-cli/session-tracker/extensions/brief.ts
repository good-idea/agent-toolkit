import { type Snapshot, statusReport, waitingForHuman } from '@good-idea/session-tracker'

const limit = 2400

function clip(value: string, max: number) {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** A bounded index, not a substitute for checking dependencies or review state. */
export function brief(snapshot: Snapshot) {
  const { workItems, threads, focus, returnTo } = snapshot
  const current = threads.find(t => t.id === focus)
  const actionable = new Set(statusReport(snapshot, 'actionable').workItems.map(item => item.id))
  const open = workItems.filter(item =>
    waitingForHuman(item) || (item.status !== 'done' && item.status !== 'parked')
  )
  const human = open.filter(waitingForHuman).length
  const parked = threads.filter(t => t.status === 'parked').length
  const lines = [
    current
      ? `Focus: ${clip(`${current.id} ${current.title}`, 120)} (${current.status})`
      : 'No focus',
    `Open: ${open.length}; human: ${human}; actionable: ${actionable.size}; parked threads: ${parked}`,
  ]
  if (current?.next) lines.push(`Next: ${clip(current.next, 180)}`)
  if (current?.statusNote) lines.push(`Note: ${clip(current.statusNote, 140)}`)
  if (current?.references?.length) lines.push(`See: ${clip(current.references[0]!, 140)}`)
  if (returnTo.length) lines.push(`Return: ${clip(returnTo.slice(-3).join(', '), 100)}`)

  function priority(item: typeof open[number]) {
    if (waitingForHuman(item)) return 0
    if (item.status === 'active') return 1
    if (item.review?.state === 'blocked') return 2
    return actionable.has(item.id) ? 3 : 4
  }
  open.sort((a, b) =>
    priority(a) - priority(b) || Number(b.thread === focus) - Number(a.thread === focus)
  )
  let summary = lines.join('\n')
  for (const [i, item] of open.entries()) {
    const gate = waitingForHuman(item) ? 'human; ' : ''
    const review = item.review ? ` review:${item.review.state}` : ''
    const next = item.review?.state === 'blocked'
      ? item.review.humanAction ?? item.review.next
      : item.review?.state === 'open'
      ? item.review.next
      : item.next
    const id = clip(`${item.thread}/${item.id}`, 60)
    const action = next ? ` → ${clip(next, 140)}` : ''
    const row = `\n${id} [${gate}${item.status}${review}] ${clip(item.title, 100)}${action}`
    const more = `\n… ${open.length - i} more; see tracker_status.`
    if (summary.length + row.length + more.length > limit) return summary + more
    summary += row
  }
  return summary
}
