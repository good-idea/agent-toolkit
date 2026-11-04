import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assignTier, readTiers } from '../extensions/tiers.js'

let dir: string
let original: string | undefined
beforeEach(() => {
  original = process.env.PI_CODING_AGENT_DIR
  dir = mkdtempSync(join(tmpdir(), 'model-tier-'))
  process.env.PI_CODING_AGENT_DIR = dir
  writeFileSync(
    join(dir, 'settings.json'),
    JSON.stringify({ theme: 'kept', selectModel: { extra: 1, tiers: { 'p/model': 'fast' } } }),
  )
})
afterEach(() => {
  if (original === undefined) delete process.env.PI_CODING_AGENT_DIR
  else process.env.PI_CODING_AGENT_DIR = original
  rmSync(dir, { recursive: true, force: true })
})
const ui = (confirm: (title: string, message: string) => Promise<boolean>) => ({
  hasUI: true,
  ui: { confirm },
})
const read = () => JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))

describe('global tiers', () => {
  it('reads exact IDs afresh, preserving versions and providers', () => {
    expect(readTiers()['p/model']).toBe('fast')
    expect(readTiers()['other/model']).toBeUndefined()
    expect(readTiers()['p/model-v2']).toBeUndefined()
    writeFileSync(
      join(dir, 'settings.json'),
      JSON.stringify({ selectModel: { tiers: { 'p/model': 'mega' } } }),
    )
    expect(readTiers()['p/model']).toBe('mega')
  })
  it('confirms the exact mapping and path and preserves unrelated settings', async () => {
    await assignTier(
      'p/model',
      'balanced',
      ui(async (_title, message) => {
        expect(message).toContain(join(dir, 'settings.json'))
        expect(message).toContain('p/model: fast → balanced')
        return true
      }),
    )
    expect(read()).toEqual({
      theme: 'kept',
      selectModel: { extra: 1, tiers: { 'p/model': 'balanced' } },
    })
  })
  it('refuses malformed files without overwriting them', async () => {
    writeFileSync(join(dir, 'settings.json'), '{ secret')
    await expect(assignTier('p/model', 'mega', ui(async () => true))).rejects.toThrow()
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).toBe('{ secret')
  })
  it('fails closed on denial, absent UI, and abort', async () => {
    const controller = new AbortController()
    await expect(assignTier('p/model', 'mega', ui(async () => false))).rejects.toThrow()
    await expect(assignTier('p/model', 'mega', { hasUI: false, ui: { confirm: async () => true } }))
      .rejects.toThrow()
    await expect(assignTier(
      'p/model',
      'mega',
      ui(async () => {
        controller.abort()
        return true
      }),
      controller.signal,
    )).rejects.toThrow()
    expect(read().selectModel.tiers['p/model']).toBe('fast')
  })
  it('rejects stale confirmations while preserving other concurrent changes', async () => {
    await expect(assignTier(
      'p/model',
      'mega',
      ui(async () => {
        writeFileSync(
          join(dir, 'settings.json'),
          JSON.stringify({ selectModel: { tiers: { 'p/model': 'balanced' } } }),
        )
        return true
      }),
    )).rejects.toThrow(/changed/)
    expect(read().selectModel.tiers['p/model']).toBe('balanced')
    await assignTier(
      'p/other',
      'fast',
      ui(async () => {
        writeFileSync(
          join(dir, 'settings.json'),
          JSON.stringify({ concurrent: true, selectModel: { tiers: { 'p/model': 'balanced' } } }),
        )
        return true
      }),
    )
    expect(read()).toEqual({
      concurrent: true,
      selectModel: { tiers: { 'p/model': 'balanced', 'p/other': 'fast' } },
    })
  })
})

it('creates a missing settings file and refuses a competing settings lock', async () => {
  const path = join(dir, 'settings.json')
  rmSync(path)
  await assignTier('p/new', 'fast', ui(async () => true))
  expect(read()).toEqual({ selectModel: { tiers: { 'p/new': 'fast' } } })
  const { default: lockfile } = await import('proper-lockfile')
  const release = lockfile.lockSync(path, { realpath: false })
  try {
    await expect(assignTier('p/new', 'mega', ui(async () => true))).rejects.toThrow()
    expect(read().selectModel.tiers['p/new']).toBe('fast')
  } finally {
    release()
  }
})
