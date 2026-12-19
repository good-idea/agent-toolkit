import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import registerTrackerCommand from './command.js'
import { refreshFooter, stopFooter } from './context.js'
import registerTrackerTools from './tools.js'

export default function registerSessionTracker(pi: ExtensionAPI): void {
  registerTrackerTools(pi)
  registerTrackerCommand(pi)
  pi.on('session_start', async (_event, ctx) => {
    await refreshFooter(ctx)
  })
  pi.on('agent_settled', async (_event, ctx) => {
    await refreshFooter(ctx)
  })
  pi.on('session_shutdown', async () => {
    stopFooter()
  })
}
