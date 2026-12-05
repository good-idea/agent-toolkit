import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'

export default function(pi: ExtensionAPI) {
  let limit = 0
  let checkIns = 0
  let active = false

  function status() {
    if (!limit) return 'Goal off (not started)'
    const state = active ? 'active' : checkIns === limit ? 'limit reached' : 'stopped'
    return `Goal: ${checkIns}/${limit} check-ins (${state})`
  }

  function update(ctx: ExtensionContext) {
    ctx.ui.setStatus('goal', limit ? status() : undefined)
  }

  pi.on('session_start', (_event, ctx) => {
    limit = 0
    checkIns = 0
    active = false
    update(ctx)
  })

  pi.registerCommand('goal', {
    description: 'Bounded proceed reminders: /goal start <max-check-ins> | status | stop',
    handler: async (args, ctx) => {
      const command = args.trim()
      if (!command || command === 'status') {
        ctx.ui.notify(status(), 'info')
        return
      }
      if (command === 'stop') {
        active = false
        update(ctx)
        ctx.ui.notify(status(), 'info')
        return
      }
      const match = /^start\s+([1-9]\d*)$/.exec(command)
      const budget = Number(match?.[1])
      if (!Number.isSafeInteger(budget)) {
        ctx.ui.notify('Usage: /goal start <positive integer> | status | stop', 'warning')
        return
      }
      if (active) {
        ctx.ui.notify(`${status()}. Stop it before starting another run.`, 'warning')
        return
      }
      limit = budget
      checkIns = 0
      active = true
      update(ctx)
      ctx.ui.notify(`${status()}. Send the task prompt to begin.`, 'info')
    },
  })

  pi.registerTool({
    name: 'goal_stop',
    label: 'Stop goal check-ins',
    description:
      'Stop automatic goal reminders when the task is done, needs human input, or cannot advance. Does not stop the current run.',
    parameters: Type.Object({}),
    async execute(_id, _params, _signal, _onUpdate, ctx) {
      active = false
      update(ctx)
      return { content: [{ type: 'text', text: status() }], details: {} }
    },
  })

  pi.on('agent_settled', (_event, ctx) => {
    // Aborts can skip the pre-settlement hook. Never carry a budget into the next prompt.
    if (!active) return
    active = false
    update(ctx)
  })

  pi.on('agent_before_settle', (event, ctx) => {
    if (!active) return
    if (event.outcome !== 'completed') {
      active = false
      update(ctx)
      return
    }
    if (event.continue || event.context.pendingMessages.length) return

    // After a normal answer, the existing context ends with an assistant message.
    // Our draft adds the user-role message that makes continuation runnable.

    checkIns++
    if (checkIns === limit) active = false
    update(ctx)
    return {
      entries: [...event.entries, {
        type: 'custom_message',
        customType: 'goal-check-in',
        content:
          `Goal check-in ${checkIns}/${limit}: If there's a useful next step within the user's instructions, take it. If you're done, blocked, or need input, call goal_stop and report where things stand.${
            active
              ? ''
              : ' This is the last automatic check-in; leave a clear resume point if work remains.'
          }`,
        display: true,
      }],
      continue: true,
    }
  })
}
