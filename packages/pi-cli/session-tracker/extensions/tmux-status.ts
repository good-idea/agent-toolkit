import { completedIds, type Snapshot, statusReport } from '@good-idea/session-tracker'

export type TmuxTrackerStatus = 'ready' | 'active' | 'waiting' | 'blocked'

export function tmuxTrackerStatus(
  snapshot: Snapshot,
  running: boolean,
): TmuxTrackerStatus | undefined {
  const threads = new Map(snapshot.threads.map(thread => [thread.id, thread]))
  const visible = (item: Snapshot['workItems'][number]) => {
    if (item.status === 'parked') return false
    for (let id: string | undefined = item.thread; id;) {
      const thread = threads.get(id)
      if (thread?.status === 'parked') return false
      id = thread?.parent
    }
    return true
  }
  const items = snapshot.workItems.filter(visible)
  if (running && items.some(item => item.status === 'active')) return 'active'
  if (items.some(item => item.status === 'waiting' || item.review?.state === 'open')) {
    return 'waiting'
  }
  const complete = completedIds(snapshot)
  if (
    items.some(item =>
      item.status === 'blocked' || item.review?.state === 'blocked'
      || (item.status === 'ready' && item.dependsOn?.some(id => !complete.has(id)))
    )
  ) return 'blocked'
  if (statusReport(snapshot, 'actionable').workItems.some(visible)) return 'ready'
}
