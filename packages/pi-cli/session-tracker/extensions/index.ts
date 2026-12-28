import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import registerTrackerCommand from './command.js'
import {
  refreshFooter,
  setTmuxTrackerRunning,
  startTmuxTracker,
  stopFooter,
  stopTmuxTracker,
} from './context.js'
import createIdleNudges from './nudge.js'
import registerRecovery from './recovery.js'
import registerTrackerTools from './tools.js'

export default function registerSessionTracker(pi: ExtensionAPI): void {
  registerTrackerTools(pi)
  registerRecovery(pi)
  const nudges = createIdleNudges(pi)
  registerTrackerCommand(pi, nudges.command)
  pi.on('session_start', async (_event, ctx) => {
    await stopTmuxTracker()
    startTmuxTracker(ctx)
    nudges.start(ctx)
    await refreshFooter(ctx)
  })
  pi.on('before_agent_start', async (_event, ctx) => {
    if (setTmuxTrackerRunning(ctx, true)) await refreshFooter(ctx)
  })
  pi.on('agent_settled', async (event, ctx) => {
    setTmuxTrackerRunning(ctx, false)
    nudges.settled('aborted' in event && event.aborted === true, ctx)
    await refreshFooter(ctx)
  })
  pi.on('session_shutdown', async () => {
    nudges.stop()
    stopFooter()
    await stopTmuxTracker()
  })
}
