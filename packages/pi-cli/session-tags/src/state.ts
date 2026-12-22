import { normalizeTags } from './config.js'

/** Stable non-context custom entry type for transcript consumers. */
export const SESSION_TAGS_CUSTOM_TYPE = 'agent-toolkit.session-tags'

export interface SessionTagsSnapshot {
  version: 1
  tags: string[]
}

/** Structural subset accepted by Pi's custom entries; no branch API required. */
export interface TagStateEntry {
  type: string
  customType?: string
  data?: unknown
}

export type ReconstructedTagState =
  | { status: 'absent' }
  | { status: 'saved'; tags: string[] }
  | { status: 'invalid'; error: string }

export function createTagSnapshot(
  tags: readonly string[],
): SessionTagsSnapshot {
  return { version: 1, tags: normalizeTags(tags) }
}

/**
 * Supply ALL session entries in append order (SessionManager.getEntries()),
 * never the active branch. The latest matching custom entry is authoritative,
 * even when empty or malformed. Invalid saved state must not initialize defaults
 * or resurrect an older snapshot. A later valid snapshot can repair it.
 * Forks/clones simply reconstruct their copied entries using this same rule.
 */
export function reconstructTagState(
  entries: readonly TagStateEntry[],
): ReconstructedTagState {
  let latest: TagStateEntry | undefined
  for (const entry of entries) {
    if (
      entry.type === 'custom'
      && entry.customType === SESSION_TAGS_CUSTOM_TYPE
    ) {
      latest = entry
    }
  }
  if (!latest) return { status: 'absent' }
  const data = latest.data
  if (
    typeof data !== 'object'
    || data === null
    || !('version' in data)
    || data.version !== 1
    || !('tags' in data)
    || !Array.isArray(data.tags)
    || !data.tags.every((tag) => typeof tag === 'string')
  ) {
    return {
      status: 'invalid',
      error: 'Saved session tagging state is invalid.',
    }
  }
  return { status: 'saved', tags: normalizeTags(data.tags) }
}
