import { formatWindowLength } from '../core/format.ts'
import { describeHttpError } from '../core/http.ts'
import type { ProviderUsage, UsageAdapter, UsageContext, UsageWindow } from '../core/types.ts'

/**
 * Path style matters. The Codex CLI normalizes ChatGPT hosts to `/backend-api`
 * and then calls `/wham/usage`; that route accepts the CLI's default
 * `User-Agent: codex-cli`. The newer `/codex/usage` + `codex_cli_rs` client
 * fingerprint is what Cloudflare's WAF challenges, so `/wham/usage` is primary
 * and `/codex/usage` is only a fallback if the route ever disappears.
 */
const USAGE_URLS = [
  'https://chatgpt.com/backend-api/wham/usage',
  'https://chatgpt.com/backend-api/codex/usage',
]

interface CodexWindow {
  used_percent?: number
  limit_window_seconds?: number
  reset_after_seconds?: number
  reset_at?: number
}

interface CodexRateLimit {
  primary_window?: CodexWindow | null
  secondary_window?: CodexWindow | null
  limit_reached?: boolean
}

interface CodexUsage {
  email?: string
  plan_type?: string
  rate_limit?: CodexRateLimit | null
  additional_rate_limits?: { limit_name?: string; rate_limit?: CodexRateLimit | null }[] | null
  credits?: { has_credits?: boolean; unlimited?: boolean; balance?: string | number } | null
  spend_control?: { reached?: boolean; individual_limit?: number | null } | null
  rate_limit_reset_credits?: { available_count?: number } | null
}

function toWindow(label: string, window: CodexWindow | null | undefined): UsageWindow | undefined {
  if (!window) return undefined
  const seconds = window.limit_window_seconds
  const resetsAt = window.reset_at
    ? window.reset_at * 1000
    : window.reset_after_seconds
    ? Date.now() + window.reset_after_seconds * 1000
    : undefined
  return {
    label: seconds ? `${label} (${formatWindowLength(seconds)})` : label,
    percent: window.used_percent,
    unit: 'percent',
    resetsAt,
  }
}

function bearer(ctx: UsageContext): string | undefined {
  if (ctx.auth.apiKey) return ctx.auth.apiKey
  const credential = ctx.credential
  if (credential && credential.type === 'oauth') return credential.access
  return undefined
}

function accountId(ctx: UsageContext): string | undefined {
  const fromHeaders = ctx.auth.headers?.['chatgpt-account-id']
    ?? ctx.auth.headers?.['ChatGPT-Account-Id']
  if (fromHeaders) return fromHeaders
  const credential = ctx.credential as { accountId?: unknown } | undefined
  return typeof credential?.accountId === 'string' ? credential.accountId : undefined
}

export const openaiCodexAdapter: UsageAdapter = {
  providerIds: ['openai-codex'],
  fallbackUrl: 'https://chatgpt.com/codex/cloud/settings/analytics#usage',

  async fetch(ctx): Promise<Partial<ProviderUsage>> {
    const token = bearer(ctx)
    if (!token) {
      return { status: 'unauthenticated', notes: ['No ChatGPT OAuth token in auth.json.'] }
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      ...(accountId(ctx) ? { 'ChatGPT-Account-Id': accountId(ctx) as string } : {}),
      'User-Agent': 'codex-cli',
    }

    let response = await ctx.http(USAGE_URLS[0] as string, { headers })
    if (response.status === 404 || response.status === 403) {
      const alternate = await ctx.http(USAGE_URLS[1] as string, { headers })
      if (alternate.ok) response = alternate
    }

    if (response.status === 401) {
      return { status: 'unauthenticated', notes: ['Token rejected. Re-run /login openai-codex.'] }
    }
    if (response.status === 403) {
      return {
        status: 'error',
        error: describeHttpError(response),
        notes: ["ChatGPT's WAF is challenging this client; retry in a few minutes."],
      }
    }
    if (!response.ok) return { status: 'error', error: describeHttpError(response) }

    const data = response.json as CodexUsage
    const windows: UsageWindow[] = []

    const primary = toWindow('Rate limit', data.rate_limit?.primary_window)
    if (primary) windows.push(primary)
    const secondary = toWindow('Rate limit', data.rate_limit?.secondary_window)
    if (secondary) windows.push(secondary)

    for (const extra of data.additional_rate_limits ?? []) {
      const name = extra.limit_name ?? 'Additional limit'
      const extraPrimary = toWindow(name, extra.rate_limit?.primary_window)
      if (extraPrimary) windows.push(extraPrimary)
      const extraSecondary = toWindow(name, extra.rate_limit?.secondary_window)
      if (extraSecondary) windows.push(extraSecondary)
    }

    const notes: string[] = []
    if (data.rate_limit?.limit_reached) notes.push('Primary rate limit reached.')
    if (data.spend_control?.reached) notes.push('Spend limit reached.')
    const resetCredits = data.rate_limit_reset_credits?.available_count
    if (typeof resetCredits === 'number' && resetCredits > 0) {
      notes.push(`${resetCredits} rate-limit reset credit(s) available.`)
    }

    const creditBalance = Number(data.credits?.balance ?? 0)
    const balance = data.credits?.unlimited
      ? { label: 'Credits', note: 'unlimited' }
      : data.credits?.has_credits || creditBalance > 0
      ? { label: 'Credits', remaining: creditBalance, currency: 'USD' }
      : undefined

    return {
      status: 'ok',
      plan: data.plan_type ? `ChatGPT ${data.plan_type}` : undefined,
      account: data.email,
      windows,
      balance,
      notes: notes.length > 0 ? notes : undefined,
    }
  },
}
