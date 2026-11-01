import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseIsoToMillis } from '../core/format.ts'
import { describeHttpError } from '../core/http.ts'
import type { ProviderUsage, UsageAdapter, UsageContext, UsageWindow } from '../core/types.ts'

const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
const PROFILE_URL = 'https://api.anthropic.com/api/oauth/profile'
const CONSOLE_USAGE = 'https://console.anthropic.com/settings/usage'
const CLAUDE_USAGE = 'https://claude.ai/settings/usage'

interface ClaudeLimit {
  kind?: string
  group?: string
  percent?: number
  severity?: string
  resets_at?: string
  scope?: { model?: { display_name?: string | null } | null; surface?: string | null } | null
  is_active?: boolean
}

interface ClaudeUsage {
  five_hour?: { utilization?: number; resets_at?: string } | null
  seven_day?: { utilization?: number; resets_at?: string } | null
  limits?: ClaudeLimit[]
  extra_usage?: {
    is_enabled?: boolean
    monthly_limit?: number | null
    used_credits?: number | null
    utilization?: number | null
    currency?: string | null
  } | null
  spend?: {
    used?: { amount_minor?: number; currency?: string; exponent?: number } | null
    limit?: { amount_minor?: number; currency?: string; exponent?: number } | null
    percent?: number
    enabled?: boolean
    balance?: { amount_minor?: number; currency?: string; exponent?: number } | null
  } | null
}

interface ClaudeProfile {
  account?: { email?: string; has_claude_max?: boolean; has_claude_pro?: boolean }
  organization?: {
    rate_limit_tier?: string
    organization_type?: string
    subscription_status?: string
  }
}

/** Read the Claude Code CLI OAuth token (macOS keychain, then credentials file). */
async function readClaudeCodeToken(ctx: UsageContext): Promise<string | undefined> {
  if (process.platform === 'darwin') {
    try {
      const result = await ctx.exec('security', [
        'find-generic-password',
        '-s',
        'Claude Code-credentials',
        '-w',
      ])
      if (result.code === 0) {
        const parsed = JSON.parse(result.stdout.trim()) as {
          claudeAiOauth?: { accessToken?: string }
        }
        if (parsed.claudeAiOauth?.accessToken) return parsed.claudeAiOauth.accessToken
      }
    } catch {
      // fall through to the file-based location
    }
  }
  try {
    const raw = await readFile(join(homedir(), '.claude', '.credentials.json'), 'utf8')
    const parsed = JSON.parse(raw) as { claudeAiOauth?: { accessToken?: string } }
    return parsed.claudeAiOauth?.accessToken
  } catch {
    return undefined
  }
}

/** Prefer pi's own credential, then fall back to the Claude Code CLI login. */
async function resolveToken(
  ctx: UsageContext,
): Promise<{ token?: string; source?: string; apiKeyOnly?: boolean }> {
  const credential = ctx.credential
  if (credential && credential.type === 'oauth') {
    return { token: credential.access, source: 'pi OAuth' }
  }
  const apiKey = ctx.auth.apiKey ?? (credential?.type === 'api_key' ? credential.key : undefined)
  if (apiKey?.startsWith('sk-ant-oat')) return { token: apiKey, source: 'pi OAuth token' }

  const cliToken = await readClaudeCodeToken(ctx)
  if (cliToken) return { token: cliToken, source: 'Claude Code CLI' }
  return { apiKeyOnly: Boolean(apiKey) }
}

function labelFor(limit: ClaudeLimit): string {
  const model = limit.scope?.model?.display_name
  switch (limit.kind) {
    case 'session':
      return 'Session (5h)'
    case 'weekly_all':
      return 'Weekly (all models)'
    case 'weekly_scoped':
      return model ? `Weekly (${model})` : 'Weekly (scoped)'
    default: {
      const base = (limit.kind ?? limit.group ?? 'limit').replace(/_/g, ' ')
      const pretty = base.charAt(0).toUpperCase() + base.slice(1)
      return model ? `${pretty} (${model})` : pretty
    }
  }
}

function money(
  value: { amount_minor?: number; currency?: string; exponent?: number } | null | undefined,
): { amount: number; currency: string } | undefined {
  if (!value || typeof value.amount_minor !== 'number') return undefined
  const exponent = value.exponent ?? 2
  return { amount: value.amount_minor / 10 ** exponent, currency: value.currency ?? 'USD' }
}

async function fetchSubscriptionUsage(
  ctx: UsageContext,
  isBridge: boolean,
): Promise<Partial<ProviderUsage>> {
  const { token, source, apiKeyOnly } = await resolveToken(ctx)

  if (!token) {
    return {
      status: 'unsupported',
      fallbackUrl: apiKeyOnly ? CONSOLE_USAGE : CLAUDE_USAGE,
      notes: apiKeyOnly
        ? [
          'API-key auth: Anthropic only reports usage to Admin API keys.',
          'Check the console usage page instead.',
        ]
        : ['No Anthropic OAuth token found (pi or Claude Code CLI).'],
    }
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    'anthropic-beta': 'oauth-2025-04-20',
    'anthropic-version': '2023-06-01',
    'User-Agent': 'pi-usage/1.0',
  }

  const [usageResponse, profileResponse] = await Promise.all([
    ctx.http(USAGE_URL, { headers }),
    ctx.http(PROFILE_URL, { headers }),
  ])

  if (usageResponse.status === 401 || usageResponse.status === 403) {
    return {
      status: 'unauthenticated',
      fallbackUrl: CLAUDE_USAGE,
      notes: [`Token rejected (${source ?? 'unknown source'}). Re-authenticate and retry.`],
    }
  }
  if (!usageResponse.ok) {
    return { status: 'error', error: describeHttpError(usageResponse), fallbackUrl: CLAUDE_USAGE }
  }

  const data = usageResponse.json as ClaudeUsage
  const profile = profileResponse.ok ? (profileResponse.json as ClaudeProfile) : undefined

  const windows: UsageWindow[] = []
  if (data.limits?.length) {
    for (const limit of data.limits) {
      windows.push({
        label: labelFor(limit),
        percent: limit.percent,
        unit: 'percent',
        resetsAt: parseIsoToMillis(limit.resets_at),
        note: limit.severity && limit.severity !== 'normal' ? limit.severity : undefined,
      })
    }
  } else {
    if (data.five_hour) {
      windows.push({
        label: 'Session (5h)',
        percent: data.five_hour.utilization,
        unit: 'percent',
        resetsAt: parseIsoToMillis(data.five_hour.resets_at),
      })
    }
    if (data.seven_day) {
      windows.push({
        label: 'Weekly',
        percent: data.seven_day.utilization,
        unit: 'percent',
        resetsAt: parseIsoToMillis(data.seven_day.resets_at),
      })
    }
  }

  const notes: string[] = []
  if (source) notes.push(`Credential: ${source}.`)
  if (isBridge) {
    notes.push('Usage is the Claude subscription behind the bridge, shared with Claude Code.')
  }

  const spendUsed = money(data.spend?.used)
  const spendLimit = money(data.spend?.limit)
  const spendBalance = money(data.spend?.balance)
  const extra = data.extra_usage

  let balance: ProviderUsage['balance']
  if (spendBalance) {
    balance = {
      label: 'Credit balance',
      remaining: spendBalance.amount,
      currency: spendBalance.currency,
    }
  } else if (extra?.is_enabled) {
    balance = {
      label: 'Extra usage',
      used: extra.used_credits ?? spendUsed?.amount,
      limit: extra.monthly_limit ?? spendLimit?.amount,
      currency: extra.currency ?? spendUsed?.currency ?? 'USD',
    }
  } else if (spendUsed) {
    balance = {
      label: 'Extra usage',
      used: spendUsed.amount,
      limit: spendLimit?.amount,
      currency: spendUsed.currency,
      note: data.spend?.enabled === false ? 'disabled' : undefined,
    }
  }

  const account = profile?.account?.email
  const tier = profile?.organization?.rate_limit_tier
  const plan = profile?.account?.has_claude_max
    ? `Claude Max${tier ? ` (${tier})` : ''}`
    : profile?.account?.has_claude_pro
    ? 'Claude Pro'
    : profile?.organization?.organization_type

  return {
    status: 'ok',
    plan,
    account,
    windows,
    balance,
    notes: notes.length > 0 ? notes : undefined,
    fallbackUrl: CLAUDE_USAGE,
  }
}

/** Anthropic direct: OAuth subscription usage, or a pointer to the console. */
export const anthropicAdapter: UsageAdapter = {
  providerIds: ['anthropic'],
  fallbackUrl: CONSOLE_USAGE,
  fetch: (ctx) => fetchSubscriptionUsage(ctx, false),
}

/**
 * pi-claude-bridge runs through the Claude Code CLI, so its credentials live
 * outside pi's auth.json — detect them directly.
 */
export const claudeBridgeAdapter: UsageAdapter = {
  providerIds: ['claude-bridge'],
  fallbackUrl: CLAUDE_USAGE,
  async detect(ctx) {
    return Boolean(await readClaudeCodeToken(ctx))
  },
  fetch: (ctx) => fetchSubscriptionUsage(ctx, true),
}
