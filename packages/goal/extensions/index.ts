import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'

export default function(pi: ExtensionAPI) {
  let limit = 0
  let checkIns = 0
  let active = false
  let goal: string | undefined

  function status() {
    if (!limit) return 'Goal off (not started)'
    const state = active
      ? goal === undefined ? 'waiting for goal prompt' : 'active'
      : checkIns === limit
      ? 'limit reached'
      : 'stopped'
    return `Goal: ${checkIns}/${limit} check-ins (${state})`
  }

  function update(ctx: ExtensionContext) {
    ctx.ui.setStatus('goal', active ? status() : undefined)
  }

  function stop(ctx: ExtensionContext) {
    active = false
    goal = undefined
    update(ctx)
  }

  pi.on('session_start', (_event, ctx) => {
    limit = 0
    checkIns = 0
    stop(ctx)
  })

  pi.registerCommand('goal', {
    description: 'Goal check-ins: /goal start <max-check-ins> [goal prompt] | status | stop',
    handler: async (args, ctx) => {
      const command = args.trim()
      if (!command || command === 'status') {
        ctx.ui.notify(goal === undefined ? status() : `${status()}\n${goal}`, 'info')
        return
      }
      if (command === 'stop' || command === 'end') {
        stop(ctx)
        ctx.ui.notify(status(), 'info')
        return
      }
      const match = /^start\s+([1-9]\d*)(?:\s+([\s\S]+))?$/.exec(command)
      const budget = Number(match?.[1])
      if (!Number.isSafeInteger(budget)) {
        ctx.ui.notify(
          'Usage: /goal start <positive integer> [goal prompt] | status | stop',
          'warning',
        )
        return
      }
      if (active) {
        ctx.ui.notify(`${status()}. Stop it before starting another run.`, 'warning')
        return
      }
      if (!ctx.isIdle()) {
        ctx.ui.notify('Wait for the current run to finish before starting a goal.', 'warning')
        return
      }
      limit = budget
      checkIns = 0
      active = true
      update(ctx)
      const prompt = match?.[2]
      if (prompt) pi.sendUserMessage(prompt)
      else ctx.ui.notify(`${status()}. Send the task prompt to begin.`, 'info')
    },
  })

  pi.on('before_agent_start', (event, ctx) => {
    // Capture only the first prompt that actually starts a run, after input handling.
    if (!active || goal !== undefined || typeof event.prompt !== 'string') return
    goal = event.prompt
    update(ctx)
  })

  pi.registerTool({
    name: 'goal_stop',
    label: 'Stop goal check-ins',
    description:
      'Stop automatic goal reminders when the task is done, needs human input, or cannot advance. Does not stop the current run.',
    parameters: Type.Object({}),
    async execute(_id, _params, _signal, _onUpdate, ctx) {
      stop(ctx)
      return { content: [{ type: 'text', text: status() }], details: {} }
    },
  })

  pi.on('agent_settled', (_event, ctx) => {
    // Aborts can skip the pre-settlement hook. Never carry a budget into the next prompt.
    if (active && goal !== undefined) stop(ctx)
  })

  pi.on('agent_before_settle', (event, ctx) => {
    if (!active || goal === undefined) return
    if (event.outcome !== 'completed') {
      stop(ctx)
      return
    }
    if (event.continue || event.context.pendingMessages.length) return

    // After a normal answer, the existing context ends with an assistant message.
    // Our draft adds the user-role message that makes continuation runnable.

    const originalGoal = goal || '(See the original user message for attachments.)'
    checkIns++
    const lastCheckIn = checkIns === limit
    if (lastCheckIn) stop(ctx)
    else update(ctx)
    return {
      entries: [...event.entries, {
        type: 'custom_message',
        customType: 'goal-check-in',
        content: [
          `Goal check-in ${checkIns}/${limit}. Original goal:`,
          originalGoal,
          "What, if anything, is still missing? Respect any later user corrections. If the goal is met, call goal_stop and report the evidence. If you're blocked or need input, call goal_stop and say what you need. Otherwise, take the next step toward the goal.",
          ...(lastCheckIn
            ? ['This is the last automatic check-in; leave a clear resume point if work remains.']
            : []),
        ].join('\n\n'),
        display: true,
      }],
      continue: true,
    }
  })
}
