import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { RawCredential, ResolvedAuth } from './types.ts'

/** Minimal slice of pi's ModelRegistry that discovery depends on. */
export interface RegistryLike {
  getAll(): { provider: string }[]
  getAvailable(): { provider: string }[]
  getRegisteredProviderIds(): readonly string[]
  getProviderAuthStatus(provider: string): { configured: boolean; source?: string; label?: string }
  getProviderDisplayName(provider: string): string
  getProviderAuth(provider: string): Promise<{ auth?: ResolvedAuth; source?: string } | undefined>
}

export interface DiscoveredProvider {
  providerId: string
  label: string
  authorized: boolean
  authSource?: string
  auth: ResolvedAuth
  credential: RawCredential
}

function agentDir(): string {
  return process.env.PI_CODING_AGENT_DIR ?? join(homedir(), '.pi', 'agent')
}

/** Raw `auth.json` contents. Adapters get their own entry via `UsageContext`. */
export async function readStoredCredentials(): Promise<Record<string, RawCredential>> {
  try {
    const raw = await readFile(join(agentDir(), 'auth.json'), 'utf8')
    const parsed = JSON.parse(raw) as Record<string, RawCredential>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Every provider pi knows about, annotated with whether authentication is
 * currently configured. Provider-specific knowledge stays out of here: the
 * caller decides which ids it has adapters for.
 */
export async function discoverProviders(registry: RegistryLike): Promise<DiscoveredProvider[]> {
  const ids = new Set<string>()
  for (const model of registry.getAll()) ids.add(model.provider)
  for (const model of registry.getAvailable()) ids.add(model.provider)
  for (const id of registry.getRegisteredProviderIds()) ids.add(id)

  const credentials = await readStoredCredentials()
  for (const id of Object.keys(credentials)) ids.add(id)

  const discovered: DiscoveredProvider[] = []
  for (const providerId of [...ids].sort()) {
    let status: { configured: boolean; source?: string; label?: string }
    try {
      status = registry.getProviderAuthStatus(providerId)
    } catch {
      status = { configured: false }
    }

    let auth: ResolvedAuth = {}
    let authSource = status.label ?? status.source
    if (status.configured) {
      try {
        const resolved = await registry.getProviderAuth(providerId)
        auth = resolved?.auth ?? {}
        authSource = resolved?.source ?? authSource
      } catch {
        // Keep the provider listed; the adapter reports the failure.
      }
    }

    let label = providerId
    try {
      label = registry.getProviderDisplayName(providerId) || providerId
    } catch {
      // fall back to the id
    }

    discovered.push({
      providerId,
      label,
      authorized: status.configured,
      authSource,
      auth,
      credential: credentials[providerId],
    })
  }

  return discovered
}
