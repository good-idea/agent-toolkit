import { getAgentDir } from '@earendil-works/pi-coding-agent'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import lockfile from 'proper-lockfile'

export type Tier = 'fast' | 'balanced' | 'flagship' | 'mega'
const tiers = ['fast', 'balanced', 'flagship', 'mega']
export function isTier(value: unknown): value is Tier {
  return typeof value === 'string' && tiers.includes(value)
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function parse(raw: string | undefined): Record<string, unknown> {
  let settings: unknown
  try {
    settings = raw === undefined ? {} : JSON.parse(raw)
  } catch {
    throw new Error('Malformed global settings; no changes made.')
  }
  if (!object(settings) || (settings.selectModel !== undefined && !object(settings.selectModel))) {
    throw new Error('Invalid selectModel settings; no changes made.')
  }
  const select = settings.selectModel as Record<string, unknown> | undefined
  if (
    select?.tiers !== undefined
    && (!object(select.tiers)
      || Object.entries(select.tiers).some(([id, tier]) => !validId(id) || !isTier(tier)))
  ) throw new Error('Invalid selectModel tiers; no changes made.')
  return settings
}
export function validId(id: string): boolean {
  return /^[^\s/]+\/[^\s/]+(?:\/[^\s/]+)*$/.test(id)
}
export function settingsPath(): string {
  return join(getAgentDir(), 'settings.json')
}
function readRaw(): string | undefined {
  try {
    return readFileSync(settingsPath(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw new Error('Cannot read global settings.')
  }
}
export function readTiers(): Record<string, Tier> {
  const settings = parse(readRaw())
  return ((settings.selectModel as Record<string, unknown> | undefined)?.tiers ?? {}) as Record<
    string,
    Tier
  >
}
export async function assignTier(
  id: string,
  tier: Tier,
  ctx: {
    hasUI: boolean
    ui: {
      confirm: (title: string, message: string, opts?: { signal?: AbortSignal }) => Promise<boolean>
    }
  },
  signal?: AbortSignal,
): Promise<void> {
  if (!validId(id) || !isTier(tier)) {
    throw new Error('Expected an exact provider/model-id and valid tier.')
  }
  if (!ctx.hasUI || typeof ctx.ui?.confirm !== 'function' || signal?.aborted) {
    throw new Error('Interactive confirmation unavailable or aborted.')
  }
  const previous = readTiers()[id] ?? null
  let approved = false
  try {
    approved = await ctx.ui.confirm(
      'Change global model tier?',
      `${settingsPath()}\n${id}: ${
        previous ?? 'null'
      } → ${tier}\nAssigning a tier does not approve model use.`,
      { signal },
    )
  } catch {
    throw new Error('Confirmation unavailable or aborted.')
  }
  if (!approved || signal?.aborted) throw new Error('Confirmation denied or aborted.')
  try {
    const path = settingsPath()
    mkdirSync(dirname(path), { recursive: true })
    const release = lockfile.lockSync(path, { realpath: false })
    let temp: string | undefined
    try {
      if (signal?.aborted) throw new Error('Aborted.')
      const settings = parse(readRaw())
      const select = (settings.selectModel ?? {}) as Record<string, unknown>
      const current = (select.tiers ?? {}) as Record<string, Tier>
      if ((current[id] ?? null) !== previous) {
        throw new Error('Mapping changed while confirmation was pending; retry.')
      }
      settings.selectModel = { ...select, tiers: { ...current, [id]: tier } }
      let mode = 0o600
      try {
        mode = statSync(path).mode & 0o777
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      temp = `${path}.${randomUUID()}.tmp`
      writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, { mode, flag: 'wx' })
      if (signal?.aborted) throw new Error('Aborted.')
      renameSync(temp, path)
      temp = undefined
    } finally {
      if (temp) {
        try {
          unlinkSync(temp)
        } catch {}
      }
      release()
    }
  } catch (error) {
    if (
      error instanceof Error
      && /^(Malformed global settings|Invalid selectModel|Mapping changed|Global settings file must exist|Aborted\.)/
        .test(error.message)
    ) throw error
    throw new Error('Could not safely update global settings.')
  }
}
