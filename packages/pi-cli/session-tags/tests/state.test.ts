import { describe, expect, it } from 'vitest'
import { createTagSnapshot, reconstructTagState } from '../src/state.js'

// Real persisted entry shape, with branch links and deliberately unordered timestamps.
function snapshot(
  id: string,
  parentId: string | null,
  data: unknown,
  timestamp = '2026-01-01T00:00:00Z',
) {
  return {
    type: 'custom',
    id,
    parentId,
    timestamp,
    customType: 'agent-toolkit.session-tags',
    data,
  }
}

describe('whole-session snapshot reconstruction', () => {
  it('distinguishes absent tagging state from a saved intentional empty list', () => {
    expect(reconstructTagState([])).toEqual({ status: 'absent' })
    expect(
      reconstructTagState([snapshot('1', null, { version: 1, tags: [] })]),
    ).toEqual({
      status: 'saved',
      tags: [],
    })
  })

  it('uses append order across branches, not timestamps or branch parent links', () => {
    const entries = [
      snapshot('1', null, { version: 1, tags: ['root'] }),
      snapshot(
        '2',
        '1',
        { version: 1, tags: ['other-branch'] },
        '2026-12-01T00:00:00Z',
      ),
      snapshot('3', '1', { version: 1, tags: ['latest'] }),
    ]
    expect(reconstructTagState(entries)).toEqual({
      status: 'saved',
      tags: ['latest'],
    })
  })

  it('replaces the complete list rather than accumulating removed tags', () => {
    expect(
      reconstructTagState([
        snapshot('1', null, { version: 1, tags: ['removed', 'kept'] }),
        snapshot('2', '1', {
          version: 1,
          tags: [' kept ', 'kept', '', 'A__b'],
        }),
      ]),
    ).toEqual({ status: 'saved', tags: ['kept', 'A__b'] })
  })

  it('ignores unrelated custom entries and context-bearing custom messages', () => {
    expect(
      reconstructTagState([
        {
          type: 'custom',
          customType: 'another-extension',
          data: { version: 1, tags: ['wrong'] },
        },
        {
          type: 'custom_message',
          customType: 'agent-toolkit.session-tags',
          data: { version: 1, tags: ['wrong'] },
        },
      ]),
    ).toEqual({ status: 'absent' })
  })

  it.each([
    undefined,
    null,
    [],
    { version: 2, tags: ['secret-canary'] },
    { tags: [] },
    { version: 1 },
    { version: 1, tags: 'secret-canary' },
    { version: 1, tags: ['valid', 42] },
  ])(
    'fails closed on malformed latest state rather than resurrecting defaults or old tags',
    (data) => {
      const state = reconstructTagState([
        snapshot('1', null, { version: 1, tags: ['old'] }),
        snapshot('2', '1', data),
      ])
      expect(state.status).toBe('invalid')
      expect(state).not.toHaveProperty('tags')
      expect(JSON.stringify(state)).not.toContain('secret-canary')
    },
  )

  it('allows a later valid saved state to repair malformed history', () => {
    expect(
      reconstructTagState([
        snapshot('1', null, null),
        snapshot('2', '1', { version: 1, tags: ['repaired'] }),
      ]),
    ).toEqual({ status: 'saved', tags: ['repaired'] })
  })

  it('preserves copied fork/clone snapshots and treats uncopied state as absent', () => {
    const copied = [snapshot('copied', null, { version: 1, tags: [] })]
    expect(reconstructTagState(copied)).toEqual({ status: 'saved', tags: [] })
    expect(reconstructTagState([{ type: 'message' }])).toEqual({
      status: 'absent',
    })
  })

  it('creates independently owned normalized complete snapshots', () => {
    const input = [' a ', 'a', 'b', '']
    const saved = createTagSnapshot(input)
    input.push('later')
    expect(saved).toEqual({ version: 1, tags: ['a', 'b'] })
    const restored = reconstructTagState([snapshot('1', null, saved)])
    saved.tags.push('after-read')
    expect(restored).toEqual({ status: 'saved', tags: ['a', 'b'] })
  })
})
