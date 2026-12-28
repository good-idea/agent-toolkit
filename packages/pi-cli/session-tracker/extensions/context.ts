import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import {
  createSessionStore,
  resolveSession,
  type Snapshot,
  statusColors,
} from '@good-idea/session-tracker'
import { lstat } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { createTmuxBadge } from './tmux-badge.js'
import { tmuxTrackerStatus } from './tmux-status.js'

let latestRefresh = 0
let timer: ReturnType<typeof setInterval> | undefined

let tmuxStatus: {
  sessionId: string
  badge: NonNullable<ReturnType<typeof createTmuxBadge>>
  running: boolean
} | undefined

export async function stopTmuxTracker(): Promise<void> {
  const old = tmuxStatus
  tmuxStatus = undefined
  await old?.badge.close()
}

export function startTmuxTracker(ctx: ExtensionContext): void {
  if (!ctx.hasUI || ctx.mode !== 'tui') return
  const badge = createTmuxBadge()
  if (badge) tmuxStatus = { badge, sessionId: ctx.sessionManager.getSessionId(), running: false }
}

export function setTmuxTrackerRunning(ctx: ExtensionContext, running: boolean): boolean {
  if (!tmuxStatus || tmuxStatus.sessionId !== ctx.sessionManager.getSessionId()) return false
  tmuxStatus.running = running
  return true
}

export function stopFooter(): void {
  latestRefresh++
  if (timer) clearInterval(timer)
  timer = undefined
}

export function trackerEnv(ctx: ExtensionContext): NodeJS.ProcessEnv {
  return { ...process.env, PI_SESSION_ID: ctx.sessionManager.getSessionId() }
}

/* The probe only skips missing sessions; all existing paths still undergo full validation. */
async function trackerExists(env: NodeJS.ProcessEnv): Promise<boolean> {
  const sessionId = env.PI_SESSION_ID
  const agentDir = env.PI_CODING_AGENT_DIR ?? join(env.HOME || userInfo().homedir, '.pi', 'agent')
  if (!sessionId || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(sessionId) || !isAbsolute(agentDir)) {
    throw new Error('Invalid tracker location')
  }
  try {
    await lstat(join(agentDir, 'session-tracker', sessionId))
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

const statusOrder = ['ready', 'active', 'waiting', 'blocked', 'done'] as const
type FooterStatus = typeof statusOrder[number]
type FooterGroup = { status: FooterStatus; count: number }

function footerGroups(snapshot: Snapshot): FooterGroup[] {
  const counts: Record<FooterStatus, number> = {
    ready: 0,
    active: 0,
    waiting: 0,
    blocked: 0,
    done: 0,
  }
  for (const workItem of snapshot.workItems) {
    if (workItem.status !== 'parked') counts[workItem.status]++
  }
  return statusOrder.flatMap(status => counts[status] ? [{ status, count: counts[status] }] : [])
}

function renderFooter(
  ctx: ExtensionContext,
  groups: FooterGroup[],
  activeFilled: boolean,
): string | undefined {
  const rendered = groups.map(({ status, count }) => {
    const symbol = status === 'done' ? '✓' : status === 'active' && !activeFilled ? '○' : '●'
    const colored = ctx.ui.theme?.fg(statusColors[status], symbol) ?? symbol
    return `${colored} ${count}`
  })
  return rendered.length ? rendered.join('  ') : undefined
}

export async function trackerStore(ctx: ExtensionContext) {
  const env = trackerEnv(ctx)
  if (!(await trackerExists(env))) return undefined
  const { root, sessionId } = await resolveSession(env)
  return createSessionStore(root, sessionId, { lockTimeoutMs: 0 })
}

export async function refreshFooter(ctx: ExtensionContext): Promise<void> {
  stopFooter()
  const refresh = latestRefresh
  if (!ctx.hasUI) return
  let snapshot: Snapshot | undefined
  try {
    snapshot = (await (await trackerStore(ctx))?.read())?.snapshot
  } catch {
    /* Missing, busy, or invalid trackers should not interrupt the session. */
  }
  if (refresh !== latestRefresh) return
  if (tmuxStatus?.sessionId === ctx.sessionManager.getSessionId()) {
    tmuxStatus.badge.set(snapshot && tmuxTrackerStatus(snapshot, tmuxStatus.running))
  }
  const groups = snapshot ? footerGroups(snapshot) : []
  let activeFilled = true
  function update(): boolean {
    try {
      ctx.ui.setStatus('session-tracker', renderFooter(ctx, groups, activeFilled))
      return true
    } catch {
      /* The host may have disposed this UI during session replacement. */
      return false
    }
  }
  if (!update() || !groups.some(group => group.status === 'active')) return
  timer = setInterval(() => {
    if (refresh !== latestRefresh) return
    activeFilled = !activeFilled
    if (!update()) stopFooter()
  }, 700)
  timer.unref()
}
