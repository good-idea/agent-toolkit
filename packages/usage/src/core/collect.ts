import type { DiscoveredProvider } from './discover.ts'
import { httpJson } from './http.ts'
import type { ExecResult, ProviderUsage, UsageAdapter, UsageContext } from './types.ts'

export type CollectionEntry =
  | { state: 'pending'; providerId: string; label: string }
  | { state: 'done'; providerId: string; label: string; usage: ProviderUsage }

export interface CollectOptions {
  providers: DiscoveredProvider[]
  adapters: UsageAdapter[]
  /** Manual-check URLs for providers without an adapter. */
  fallbackUrls?: Record<string, string>
  signal: AbortSignal
  exec: (command: string, args: string[]) => Promise<ExecResult>
  onUpdate?: (entries: CollectionEntry[]) => void
}

function buildContext(provider: DiscoveredProvider, options: CollectOptions): UsageContext {
  return {
    providerId: provider.providerId,
    label: provider.label,
    auth: provider.auth,
    authSource: provider.authSource,
    credential: provider.credential,
    signal: options.signal,
    http: (url, init) => httpJson(url, { ...init, signal: options.signal }),
    exec: options.exec,
  }
}

/**
 * Pick the providers worth showing: anything pi is authorized for, plus
 * providers whose adapter opts in via `detect()` (credentials owned elsewhere,
 * e.g. the Claude Code CLI).
 */
export async function selectTargets(
  providers: DiscoveredProvider[],
  adapters: UsageAdapter[],
  options: CollectOptions,
): Promise<{ provider: DiscoveredProvider; adapter?: UsageAdapter }[]> {
  const byId = new Map<string, UsageAdapter>()
  for (const adapter of adapters) {
    for (const id of adapter.providerIds) byId.set(id, adapter)
  }

  const targets: { provider: DiscoveredProvider; adapter?: UsageAdapter }[] = []
  for (const provider of providers) {
    const adapter = byId.get(provider.providerId)
    if (provider.authorized) {
      targets.push({ provider, adapter })
      continue
    }
    if (!adapter?.detect) continue
    try {
      if (await adapter.detect(buildContext(provider, options))) targets.push({ provider, adapter })
    } catch {
      // Detection failures simply hide the provider.
    }
  }
  return targets
}

async function runAdapter(
  provider: DiscoveredProvider,
  adapter: UsageAdapter | undefined,
  options: CollectOptions,
): Promise<ProviderUsage> {
  const base: ProviderUsage = {
    providerId: provider.providerId,
    label: provider.label,
    status: 'ok',
    authSource: provider.authSource,
    fallbackUrl: adapter?.fallbackUrl ?? options.fallbackUrls?.[provider.providerId],
  }

  if (!adapter) {
    return {
      ...base,
      status: 'unsupported',
      notes: ['No usage adapter for this provider yet.'],
    }
  }

  try {
    const partial = await adapter.fetch(buildContext(provider, options))
    return { ...base, ...partial, fallbackUrl: partial.fallbackUrl ?? base.fallbackUrl }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { ...base, status: 'error', error: message }
  }
}

/**
 * Fetch every provider concurrently, publishing the entry list after each
 * completion so the UI can show per-provider loading state.
 */
export async function collectUsage(options: CollectOptions): Promise<CollectionEntry[]> {
  const targets = await selectTargets(options.providers, options.adapters, options)

  const entries: CollectionEntry[] = targets.map(({ provider }) => ({
    state: 'pending',
    providerId: provider.providerId,
    label: provider.label,
  }))
  options.onUpdate?.(entries)

  await Promise.all(
    targets.map(async ({ provider, adapter }, index) => {
      const usage = await runAdapter(provider, adapter, options)
      entries[index] = { state: 'done', providerId: provider.providerId, label: usage.label, usage }
      options.onUpdate?.(entries)
    }),
  )

  return entries
}
