import { getAgentDir } from '@earendil-works/pi-coding-agent'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export function normalizeTags(tags: readonly string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))]
}

export function mergeTags(...sources: (readonly string[])[]): string[] {
  return normalizeTags(sources.flatMap((tags) => [...tags]))
}

export type SessionTagsConfigSource = 'project' | 'dotenv' | 'personal'

/** Deliberately excludes paths, file contents, and underlying parser errors. */
export class SessionTagsConfigError extends Error {
  constructor(public readonly source: SessionTagsConfigSource) {
    super(`Unable to read valid session tagging configuration (${source}).`)
    this.name = 'SessionTagsConfigError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((tag) => typeof tag === 'string')
}

async function readOptionalFile(
  path: string,
  source: SessionTagsConfigSource,
): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') return undefined
    throw new SessionTagsConfigError(source)
  }
}

async function readSettings(
  path: string,
  source: SessionTagsConfigSource,
): Promise<Record<string, unknown> | undefined> {
  const text = await readOptionalFile(path, source)
  if (text === undefined) return undefined
  try {
    const value: unknown = JSON.parse(text)
    if (!isRecord(value)) throw new SessionTagsConfigError(source)
    return value
  } catch {
    throw new SessionTagsConfigError(source)
  }
}

/**
 * Only PI_SESSION_TAGS assignments are parsed. Supported literal syntax:
 * optional `export`, spaces around `=`, single-line bare/single/double-quoted
 * values, and comments after a quoted value or whitespace before `#` in a
 * bare value. Duplicate assignments use the last value. Quotes do not escape;
 * backslashes and `$` are literal (never expanded). Bare values cannot contain
 * quotes; spaces are literal and tag edges are trimmed. Unrelated lines are
 * ignored even if malformed.
 * Nothing is executed, sourced, or copied into the process environment.
 */
export function parseLiteralEnvTags(text: string): string[] {
  let tags: string[] = []
  for (const line of text.split(/\r?\n/)) {
    const candidate = line.trimStart().replace(/^export\s+/, '')
    if (!/^PI_SESSION_TAGS(?:\s|=|$)/.test(candidate)) continue
    const assignment = /^PI_SESSION_TAGS\s*=\s*(.*)$/.exec(candidate)
    if (!assignment) throw new SessionTagsConfigError('dotenv')
    const raw = assignment[1].trim()
    let literal: string
    if (raw.startsWith('"') || raw.startsWith("'")) {
      const quote = raw[0]
      const end = raw.indexOf(quote, 1)
      if (end < 0 || !/^\s*(?:#.*)?$/.test(raw.slice(end + 1))) {
        throw new SessionTagsConfigError('dotenv')
      }
      literal = raw.slice(1, end)
    } else {
      literal = raw.replace(/(?:^|\s+)#.*$/, '').trim()
      if (/['"]/.test(literal)) throw new SessionTagsConfigError('dotenv')
    }
    tags = normalizeTags(literal.split(','))
  }
  return tags
}

export interface DefaultTagsOptions {
  cwd: string
  env?: Readonly<Record<string, string | undefined>>
  inheritedTags?: readonly string[]
}

/** Personal tags are intentionally not a default source. */
export async function readDefaultTags({
  cwd,
  env = process.env,
  inheritedTags = [],
}: DefaultTagsOptions): Promise<string[]> {
  const project = await readSettings(
    join(cwd, '.pi', 'session-settings.json'),
    'project',
  )
  if (project?.tags !== undefined && !isStringArray(project.tags)) {
    throw new SessionTagsConfigError('project')
  }
  const dotenv = await readOptionalFile(join(cwd, '.env'), 'dotenv')
  return mergeTags(
    (project?.tags as string[] | undefined) ?? [],
    dotenv === undefined ? [] : parseLiteralEnvTags(dotenv),
    env.PI_SESSION_TAGS?.split(',') ?? [],
    inheritedTags,
  )
}

export interface PersonalPermissions {
  allowUnattendedAdditions: boolean
}

export interface PersonalPermissionsOptions {
  agentDir?: string
}

/** Only the user-owned agent directory can authorize unattended additions. */
export async function readPersonalPermissions({
  agentDir,
}: PersonalPermissionsOptions = {}): Promise<PersonalPermissions> {
  // Pi owns production directory resolution, including tilde expansion and empty overrides.
  const directory = agentDir || getAgentDir()
  const settings = await readSettings(
    join(directory, 'session-settings.json'),
    'personal',
  )
  const permission = settings?.allowUnattendedAdditions
  if (permission !== undefined && typeof permission !== 'boolean') {
    throw new SessionTagsConfigError('personal')
  }
  return { allowUnattendedAdditions: permission === true }
}
