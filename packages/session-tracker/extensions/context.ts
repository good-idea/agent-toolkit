import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { lstat } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { statusReport } from '../report.js'
import { resolveSession } from '../session.js'
import { createSessionStore } from '../store.js'

let latestRefresh = 0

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

export async function refreshFooter(ctx: ExtensionContext): Promise<void> {
  const refresh = ++latestRefresh
  if (!ctx.hasUI) return
  let status: string | undefined
  try {
    const env = trackerEnv(ctx)
    if (await trackerExists(env)) {
      const { root, sessionId } = await resolveSession(env)
      const { snapshot } = await createSessionStore(root, sessionId, { lockTimeoutMs: 0 }).read()
      const batch = statusReport(snapshot, 'batch').patches.length
      const attention = statusReport(snapshot, 'attention').patches.length
      status = `tracker: ${snapshot.focus ?? 'no focus'} | batch ${batch} | human ${attention}`
    }
  } catch {
    /* Missing, busy, or invalid trackers should not interrupt the session. */
  }
  try {
    if (refresh === latestRefresh) ctx.ui.setStatus('session-tracker', status)
  } catch {
    /* The host may have already disposed this UI during session replacement. */
  }
}
