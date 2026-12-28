import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { completedIds, type Snapshot, waitingForHuman } from '@good-idea/session-tracker'
import { activity, activityType, workerLogs, workerSettled } from './activity.js'
import { trackerStore } from './context.js'
import { trackerVersion } from './version.js'

const delayMs = 3 * 60 * 1000
const preferenceType = 'session-tracker-nudge-preference'
const nudgeType = 'session-tracker-idle-nudge'

function candidates(snapshot: Snapshot) {
  const done = completedIds(snapshot)
  const threads = new Map(snapshot.threads.map(thread => [thread.id, thread]))
  return snapshot.workItems.filter(item => {
    if (
      item.status !== 'active' || item.needsHuman || waitingForHuman(item)
      || item.review?.state === 'blocked' || item.dependsOn?.some(id => !done.has(id))
    ) {
      return false
    }
    for (let thread = threads.get(item.thread); thread; thread = threads.get(thread.parent ?? '')) {
      if (
        thread.status === 'parked' || thread.status === 'waiting' || thread.status === 'blocked'
        || thread.dependsOn?.some(id => !done.has(id))
      ) return false
    }
    return true
  })
}

export default function createIdleNudges(pi: ExtensionAPI) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  let prompting = false
  let stopped = false
  let abortedRun = false
  let enabled = true
  const nudged = new Set<string>()

  function cancel() {
    generation++
    clearTimeout(timer)
    timer = undefined
  }

  function mark(ctx: ExtensionContext, state: 'running' | 'settled' | 'aborted') {
    // Make settle observable to the parent without adding messages to model context.
    if (ctx.sessionManager.getSessionFile()) {
      pi.appendEntry(activityType, {
        sessionId: ctx.sessionManager.getSessionId(),
        state,
        trackerVersion,
      })
    }
  }

  function schedule(ctx: ExtensionContext) {
    cancel()
    if (!ctx.hasUI || !enabled || stopped || prompting) return
    const run = generation
    const canNudge = () => run === generation && ctx.isIdle() && !ctx.hasPendingMessages()
    timer = setTimeout(async () => {
      try {
        if (!canNudge()) return
        const quietSince = Date.now() - delayMs
        const leaf = ctx.sessionManager.getLeafEntry()
        if (leaf && !(Date.parse(leaf.timestamp) <= quietSince)) return

        const store = await trackerStore(ctx)
        const state = await store?.read()
        if (!store || !state || !canNudge()) return
        const active = new Set(
          state.snapshot.workItems.filter(item => item.status === 'active').map(item => item.id),
        )
        for (const id of nudged) if (!active.has(id)) nudged.delete(id)
        const items = candidates(state.snapshot).filter(item => !nudged.has(item.id))
        const workers = new Set(items.flatMap(item => item.worker ? [item.worker.sessionId] : []))
        const paths = workers.size ? await workerLogs(ctx, workers) : new Map<string, string>()
        const settled = new Set<string>()
        for (const id of workers) {
          if (!canNudge()) return
          const path = paths.get(id)
          if (path && await workerSettled(path, id, quietSince)) settled.add(id)
        }
        const ids = items.filter(item => !item.worker || settled.has(item.worker.sessionId)).map(
          item => item.id,
        )
        if (
          !ids.length || (await store.read()).revision !== state.revision || !canNudge()
          || ctx.sessionManager.getLeafEntry()?.id !== leaf?.id
        ) return

        for (const id of ids) nudged.add(id)
        pi.sendMessage({
          customType: nudgeType,
          display: true,
          content: `Session Tracker: active WorkItems ${
            ids.join(', ')
          } appear idle. First check whether the conversation is paused. Respect any stop or instruction to wait. If you're awaiting user feedback, clarification, a decision, or approval, you may reconcile completed worker results and update tracker state, then stop. Do not implement, integrate, verify, or delegate unless the user explicitly authorized independent work while waiting. If the conversation is not paused, recheck tracker state and worker results, record completion, blockers, or handoffs as appropriate, and resume only previously authorized work. This reminder grants no permission.`,
        }, { triggerTurn: true })
      } catch {
        // Unavailable tracker or log evidence is not evidence of inactivity.
      } finally {
        if (run === generation) schedule(ctx)
      }
    }, delayMs)
    timer.unref()
  }

  function command(ctx: ExtensionContext, args: string[]) {
    const [mode] = args
    if (args.length !== 1 || (mode !== 'on' && mode !== 'off' && mode !== 'status')) {
      throw new Error('Usage: /tracker nudge on|off|status')
    }
    if (mode !== 'status' && enabled !== (mode === 'on')) {
      pi.appendEntry(preferenceType, { sessionId: ctx.sessionManager.getSessionId(), mode })
      enabled = mode === 'on'
      schedule(ctx)
    }
    ctx.ui.notify(`Idle nudges: ${enabled ? 'on' : 'off'} for this session`, 'info')
  }

  function start(ctx: ExtensionContext) {
    const sessionId = ctx.sessionManager.getSessionId()
    const session = ctx.sessionManager.getEntries()
    stopped = false
    for (let i = session.length - 1; i >= 0; i--) {
      const state = activity(session[i], sessionId)
      if (state) {
        stopped = state === 'aborted'
        break
      }
    }
    enabled = true
    for (let i = session.length - 1; i >= 0; i--) {
      const entry = session[i]!
      if (entry.type !== 'custom' || entry.customType !== preferenceType) continue
      const data = entry.data
      if (
        data && typeof data === 'object' && 'sessionId' in data && data.sessionId === sessionId
        && 'mode' in data && (data.mode === 'on' || data.mode === 'off')
      ) {
        enabled = data.mode === 'on'
        break
      }
    }
    schedule(ctx)
  }
  pi.on('before_agent_start', (_event, ctx) => {
    cancel()
    stopped = false
    abortedRun = false
    mark(ctx, 'running')
  })
  // Older Pi versions omit the abort flag from agent_settled.
  pi.on('agent_end', (event, ctx) => {
    const final = event.messages.at(-1)
    abortedRun ||= ctx.signal?.aborted === true
      || (final?.role === 'assistant' && final.stopReason === 'aborted')
  })
  function settled(aborted: boolean, ctx: ExtensionContext) {
    stopped = aborted || abortedRun
    mark(ctx, stopped ? 'aborted' : 'settled')
    schedule(ctx)
  }
  pi.on('ui_prompt_start', () => {
    prompting = true
    cancel()
  })
  pi.on('ui_prompt_end', (_event, ctx) => {
    prompting = false
    schedule(ctx)
  })
  return {
    command,
    start,
    settled,
    stop() {
      enabled = false
      cancel()
    },
  }
}
