import type { HttpResponse } from './types.ts'

const DEFAULT_TIMEOUT_MS = 12_000

/**
 * JSON fetch that never throws on HTTP status. Adapters need to branch on
 * status codes (403 = "no subscription", 401 = "stale credential"), so the
 * status is data, not an exception.
 */
export async function httpJson(
  url: string,
  init: {
    method?: string
    headers?: Record<string, string>
    body?: string
    signal?: AbortSignal
    timeoutMs?: number
  } = {},
): Promise<HttpResponse> {
  const timeout = AbortSignal.timeout(init.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout

  const response = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { Accept: 'application/json', ...(init.headers ?? {}) },
    body: init.body,
    signal,
  })

  const text = await response.text()
  let json: unknown
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    json = undefined
  }

  return { ok: response.ok, status: response.status, json, text }
}

export function describeHttpError(response: HttpResponse): string {
  const body = response.json as
    | { error?: { message?: string }; detail?: string; message?: string }
    | undefined
  const message = body?.error?.message ?? body?.detail ?? body?.message
  if (message) return `HTTP ${response.status}: ${message}`

  const text = response.text.trim()
  if (text.startsWith('<')) {
    return /cf_chl|cloudflare|Enable JavaScript/i.test(text)
      ? `HTTP ${response.status}: blocked by a Cloudflare challenge`
      : `HTTP ${response.status}: HTML response instead of JSON`
  }

  const snippet = text.slice(0, 120).replace(/\s+/g, ' ')
  return snippet ? `HTTP ${response.status}: ${snippet}` : `HTTP ${response.status}`
}
