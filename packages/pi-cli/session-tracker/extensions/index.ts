import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import registerTrackerCommand from './command.js'
import { refreshFooter, stopFooter } from './context.js'
import createIdleNudges from './nudge.js'
import registerTrackerTools from './tools.js'

export default function registerSessionTracker(pi: ExtensionAPI): void {
  registerTrackerTools(pi)
  registerTrackerCommand(pi)
  const nudges = createIdleNudges(pi)
  pi.on('session_start', async (_event, ctx) => {
    nudges.start(ctx)
    await refreshFooter(ctx)
  })
  pi.on('agent_settled', async (event, ctx) => {
    nudges.settled('aborted' in event && event.aborted === true, ctx)
    await refreshFooter(ctx)
  })
  pi.on('session_shutdown', async () => {
    nudges.stop()
    stopFooter()
  })
}
