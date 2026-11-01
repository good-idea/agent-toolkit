/**
 * Provider-agnostic usage model.
 *
 * The core never knows anything about a specific provider: it discovers which
 * providers pi is currently authorized for, hands each matching adapter a
 * `UsageContext`, and renders whatever normalized `ProviderUsage` comes back.
 */

export type UsageUnit = 'percent' | 'usd' | 'tokens' | 'requests' | 'credits'

export interface UsageWindow {
  /** Short label, e.g. "Session (5h)" or "Weekly". */
  label: string
  /** 0-100. Preferred signal for rendering a bar. */
  percent?: number
  used?: number
  limit?: number
  unit?: UsageUnit
  /** Epoch millis when the window resets. */
  resetsAt?: number
  note?: string
}

export interface UsageBalance {
  label?: string
  remaining?: number
  used?: number
  limit?: number
  currency?: string
  note?: string
}

export type UsageStatus = 'ok' | 'unsupported' | 'unauthenticated' | 'error'

export interface ProviderUsage {
  providerId: string
  label: string
  status: UsageStatus
  /** Plan / tier / subscription description. */
  plan?: string
  /** Account identity (email, workspace, org). */
  account?: string
  windows?: UsageWindow[]
  balance?: UsageBalance
  notes?: string[]
  error?: string
  /** Where the user can check this provider manually in a browser. */
  fallbackUrl?: string
  /** Human-readable description of the credential pi resolved. */
  authSource?: string
}

export interface ResolvedAuth {
  apiKey?: string
  headers?: Record<string, string>
  baseUrl?: string
}

/** Raw `auth.json` credential entry, as stored by pi. */
export type RawCredential =
  | { type: 'api_key'; key?: string; env?: Record<string, string> }
  | ({ type: 'oauth'; access: string; refresh: string; expires: number } & Record<string, unknown>)
  | undefined

export interface ExecResult {
  stdout: string
  stderr: string
  code: number | null
}

export interface HttpResponse {
  ok: boolean
  status: number
  json: unknown
  text: string
}

export interface UsageContext {
  providerId: string
  label: string
  /** Credential resolved by pi (`modelRegistry.getProviderAuth`). */
  auth: ResolvedAuth
  authSource?: string
  /** Raw stored credential, for adapters that need extra fields (accountId, …). */
  credential: RawCredential
  signal: AbortSignal
  /** GET/POST JSON without throwing on non-2xx, so adapters can inspect status. */
  http(
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<HttpResponse>
  exec(command: string, args: string[]): Promise<ExecResult>
}

/**
 * A provider-specific implementation. Adapters return a partial report; the
 * core fills in `providerId`, `label`, `authSource`, and the fallback URL.
 */
export interface UsageAdapter {
  /** pi provider ids this adapter handles. */
  providerIds: string[]
  /** Manual check URL, used both as metadata and as the degraded fallback. */
  fallbackUrl?: string
  /**
   * Report on a provider pi is not authorized for (e.g. claude-bridge, whose
   * credentials live outside pi). Return false to stay hidden.
   */
  detect?(ctx: UsageContext): boolean | Promise<boolean>
  fetch(ctx: UsageContext): Promise<Partial<ProviderUsage>>
}
