import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { reconstructTagState } from '@good-idea/session-tags/state'
import { type Static, Type } from 'typebox'

const schema = Type.Object({
  scope: Type.Optional(
    Type.Union([Type.Literal('branch'), Type.Literal('all')], {
      description:
        'Inspect only the current conversation branch, or all entries in the session file. Defaults to branch.',
    }),
  ),
})

type SessionInfoParams = Static<typeof schema>

type ModelStats = {
  provider: string
  model: string
  turns: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  totalTokens: number
  cost: number
  firstSeen?: string
  lastSeen?: string
}

type SessionInfo = {
  scope: 'branch' | 'all'
  sessionFile: string | null
  currentModel: string | null
  tags?: string[]
  tagsError?: string
  modelsUsed: ModelStats[]
  modelSwitches: Array<{
    provider: string
    model: string
    at?: string
  }>
}

// biome-ignore lint/suspicious/noExplicitAny: session entries include legacy SDK payloads; each consumed property is narrowed below.
function isObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null
}

function collectSessionInfo(ctx: ExtensionContext, params: SessionInfoParams = {}): SessionInfo {
  const scope = params.scope ?? 'branch'
  const allEntries = ctx.sessionManager.getEntries()
  const entries = scope === 'all' ? allEntries : ctx.sessionManager.getBranch()
  // Tags are whole-session metadata, regardless of the model accounting scope.
  const tagState = reconstructTagState(allEntries)
  const models = new Map<string, ModelStats>()
  const modelSwitches: SessionInfo['modelSwitches'] = []

  for (const entry of entries) {
    if (!isObject(entry)) continue

    if (entry.type === 'model_change') {
      const provider = typeof entry.provider === 'string' ? entry.provider : 'unknown'
      const model = typeof entry.modelId === 'string' ? entry.modelId : 'unknown'
      modelSwitches.push({
        provider,
        model,
        at: typeof entry.timestamp === 'string' ? entry.timestamp : undefined,
      })
      continue
    }

    if (
      entry.type !== 'message' || !isObject(entry.message) || entry.message.role !== 'assistant'
    ) continue

    const provider = typeof entry.message.provider === 'string' ? entry.message.provider : 'unknown'
    const model = typeof entry.message.model === 'string' ? entry.message.model : 'unknown'
    const key = `${provider}/${model}`
    const usage: Partial<typeof entry.message.usage> = isObject(entry.message.usage)
      ? entry.message.usage
      : {}
    const cost = isObject(usage.cost) && typeof usage.cost.total === 'number' ? usage.cost.total : 0
    const timestamp = typeof entry.timestamp === 'string' ? entry.timestamp : undefined

    const stats = models.get(key) ?? {
      provider,
      model,
      turns: 0,
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: 0,
      firstSeen: timestamp,
      lastSeen: timestamp,
    }

    stats.turns += 1
    stats.input += typeof usage.input === 'number' ? usage.input : 0
    stats.output += typeof usage.output === 'number' ? usage.output : 0
    stats.cacheRead += typeof usage.cacheRead === 'number' ? usage.cacheRead : 0
    stats.cacheWrite += typeof usage.cacheWrite === 'number' ? usage.cacheWrite : 0
    stats.totalTokens += typeof usage.totalTokens === 'number' ? usage.totalTokens : 0
    stats.cost += cost
    stats.lastSeen = timestamp ?? stats.lastSeen

    models.set(key, stats)
  }

  return {
    scope,
    sessionFile: ctx.sessionManager.getSessionFile() ?? null,
    currentModel: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : null,
    ...(tagState.status === 'saved' ? { tags: tagState.tags } : {}),
    ...(tagState.status === 'invalid' ? { tagsError: tagState.error } : {}),
    modelsUsed: [...models.values()],
    modelSwitches,
  }
}

function formatSessionInfo(info: SessionInfo): string {
  const lines = [
    `Session file: ${info.sessionFile ?? 'ephemeral'}`,
    `Current model: ${info.currentModel ?? 'none'}`,
    `Scope: ${info.scope}`,
  ]

  if (info.tags !== undefined) {
    lines.push(`Tags: ${JSON.stringify(info.tags)}`)
  } else if (info.tagsError) {
    lines.push(`Tags: unavailable (${info.tagsError})`)
  }
  lines.push('', 'Models used:')

  if (info.modelsUsed.length === 0) {
    lines.push('- None recorded yet.')
  } else {
    for (const m of info.modelsUsed) {
      lines.push(
        `- ${m.provider}/${m.model}: ${m.turns} turn${m.turns === 1 ? '' : 's'}, `
          + `${m.totalTokens.toLocaleString()} tokens, $${m.cost.toFixed(6)}`,
      )
    }
  }

  if (info.modelSwitches.length > 0) {
    lines.push('', 'Model switches:')
    for (const s of info.modelSwitches) {
      lines.push(`- ${s.provider}/${s.model}${s.at ? ` at ${s.at}` : ''}`)
    }
  }

  return lines.join('\n')
}

export default function sessionInfo(pi: ExtensionAPI) {
  pi.registerTool({
    name: 'session_info',
    label: 'Session Info',
    description:
      'Return metadata about the current Pi session, including models used and saved session tags.',
    promptSnippet:
      'Inspect current session metadata such as models used, model switches, token usage, cost, and saved session tags.',
    promptGuidelines: [
      'Use session_info when the user asks what models were used in this session or asks about session-level metadata.',
    ],
    parameters: schema,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const info = collectSessionInfo(ctx, params)
      return {
        content: [{ type: 'text', text: formatSessionInfo(info) }],
        details: info,
      }
    },
  })

  pi.registerCommand('session-info', {
    description:
      'Show session metadata, including models used and saved session tags. Usage: /session-info [all|branch]',
    handler: async (args, ctx) => {
      const scope = args.trim() === 'all' ? 'all' : 'branch'
      const info = collectSessionInfo(ctx, { scope })
      ctx.ui.notify(formatSessionInfo(info), 'info')
    },
  })
}
