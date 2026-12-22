import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { createActivity, parseMode } from '../src/activity.js'
import { createSender, type DeliveryIssue } from '../src/sender.js'

const messages: Record<DeliveryIssue, string> = {
  'missing-cli': 'wakatime-cli not found. Install it on PATH or in the WakaTime home directory.',
  'send-failed': 'Could not send a heartbeat. Check the WakaTime CLI configuration and logs.',
  overflow: 'The heartbeat queue is full; dropping new heartbeats.',
}

function warn(ctx: ExtensionContext, message: string) {
  if (ctx.hasUI) ctx.ui.notify(`WakaTime: ${message}`, 'warning')
  else process.stderr.write(`WakaTime: ${message}\n`)
}

export default function wakatime(pi: ExtensionAPI) {
  let current: {
    activity: ReturnType<typeof createActivity>
    sender: ReturnType<typeof createSender>
    unsubscribe?: () => void
  } | undefined

  pi.registerFlag('wakatime-mode', {
    description: 'WakaTime activity classification: auto, human, or agent',
    type: 'string',
  })

  pi.on('session_start', (event, ctx) => {
    const requested = event.reason === 'startup' ? pi.getFlag('wakatime-mode') : undefined
    const mode = parseMode(requested)
    if (requested !== undefined && mode === undefined) {
      warn(ctx, 'Invalid --wakatime-mode; using auto. Expected auto, human, or agent.')
    }

    const sender = createSender((issue) => warn(ctx, messages[issue]))
    const activity = createActivity(ctx.cwd, mode ?? 'auto', sender.enqueue)
    const unsubscribe = ctx.mode === 'tui'
      ? ctx.ui.onTerminalInput((key) => {
        activity.terminalInput(key, () => ctx.ui.getEditorText())
        return undefined
      })
      : undefined
    current = { activity, sender, unsubscribe }
  })

  pi.on('input', (event, ctx) => {
    if (ctx.mode === 'tui') current?.activity.input(event)
  })
  pi.on('ui_prompt_start', () => current?.activity.setWaitingForUi(true))
  pi.on('ui_prompt_end', () => current?.activity.setWaitingForUi(false))

  const agentActivity = () => current?.activity.agentActivity()
  pi.on('agent_start', agentActivity)
  pi.on('turn_start', agentActivity)
  pi.on('turn_end', agentActivity)
  pi.on('tool_call', agentActivity)
  pi.on('tool_result', agentActivity)

  pi.registerCommand('wakatime-mode', {
    description: 'Show or set this session’s WakaTime mode: auto, human, or agent',
    handler: async (args, ctx) => {
      if (!current) return
      const text = args.trim()
      if (text) {
        const mode = parseMode(text)
        if (!mode) {
          warn(ctx, 'Usage: /wakatime-mode [auto|human|agent]')
          return
        }
        current.activity.setMode(mode)
      }
      if (ctx.hasUI) ctx.ui.notify(`WakaTime mode: ${current.activity.mode}`, 'info')
    },
  })

  pi.on('session_shutdown', async () => {
    const session = current
    current = undefined
    session?.unsubscribe?.()
    await session?.sender.close()
  })
}
