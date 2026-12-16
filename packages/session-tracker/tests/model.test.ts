import { describe, expect, it } from 'vitest'
import { parseSnapshot } from '../model.js'

function snapshot() {
  return {
    version: 1,
    focus: 'B',
    returnTo: ['A'],
    threads: [
      { id: 'A', title: 'Build tracker', status: 'planning', next: 'Review model' },
      { id: 'B', title: 'Review notepad', status: 'active', raisedDuring: 'A' },
    ],
    patches: [
      { id: '03', thread: 'A', title: 'Model', status: 'approved' },
      {
        id: '04',
        thread: 'A',
        title: 'Storage',
        status: 'ready',
        dependsOn: ['03'],
        statusNote: 'Storage has no CLI yet.',
        references: ['DISCOVERY.md#storage'],
      },
    ],
    batch: { approved: ['03'] },
  }
}

describe('parseSnapshot', () => {
  it('preserves IDs, the focus return point, and Markdown anchors without treating ready as authorized', () => {
    const parsed = parseSnapshot(snapshot())
    expect(parsed.focus).toBe('B')
    expect(parsed.returnTo).toEqual(['A'])
    expect(parsed.patches[1]).toMatchObject({
      id: '04',
      statusNote: 'Storage has no CLI yet.',
      references: ['DISCOVERY.md#storage'],
      dependsOn: ['03'],
    })
    expect(parsed.batch?.approved).toEqual(['03'])
  })

  it.each(
    [
      ['numeric ID', { id: 4 }, /patches\.1\.id/],
      ['duplicate ID', { id: 'A' }, /duplicate ID/i],
      ['missing owner', { thread: 'C' }, /unknown thread/i],
      ['merge state', { status: 'merged' }, /patches\.1\.status/],
      ['missing prerequisite', { dependsOn: ['02'] }, /unknown dependency/i],
      ['self dependency', { dependsOn: ['04'] }, /dependency cycle/i],
      ['self parent', { parent: '04' }, /parent cycle/i],
      ['multiline status note', { statusNote: 'First line\nSecond line' }, /statusNote/],
    ] as const,
  )('rejects a patch with %s', (_, overrides, error) => {
    const base = snapshot()
    const patches = [base.patches[0], { ...base.patches[1], ...overrides }]
    expect(() => parseSnapshot({ ...base, patches })).toThrow(error)
  })

  it('accepts optional review choice and grouping without changing authorization', () => {
    const base = snapshot()
    const patches = [
      { ...base.patches[0], reviewMode: 'agent' as const, standalone: false, companions: ['04'] },
      { ...base.patches[1], reviewMode: 'human' as const, standalone: true },
    ]
    const parsed = parseSnapshot({ ...base, patches, batch: undefined })
    expect(parsed.patches[0]).toMatchObject({ reviewMode: 'agent', companions: ['04'] })
    expect(parsed.patches[1]).toMatchObject({ reviewMode: 'human', standalone: true })
    expect(parsed.patches[0]?.status).toBe('approved')
  })

  it.each(
    [
      ['unknown companion', ['99'], false, /invalid companion/i],
      ['self companion', ['04'], false, /invalid companion/i],
      ['duplicate companion', ['03', '03'], false, /invalid companion/i],
      ['companions on a standalone patch', ['03'], true, /standalone/i],
    ] as const,
  )('rejects %s', (_, companions, standalone, error) => {
    const base = snapshot()
    const patches = [base.patches[0], { ...base.patches[1], companions, standalone }]
    expect(() => parseSnapshot({ ...base, patches })).toThrow(error)
  })

  it('keeps companion grouping separate from dependency cycle detection', () => {
    const base = snapshot()
    const patches = [
      { ...base.patches[0], companions: ['04'] },
      { ...base.patches[1], companions: ['03'] },
    ]
    expect(() => parseSnapshot({ ...base, patches })).not.toThrow()
  })

  it('distinguishes agent verification from human approval and accepts older snapshots', () => {
    const base = snapshot()
    const patches = [
      { ...base.patches[0], status: 'agent-reviewed' as const },
      base.patches[1],
    ]
    expect(parseSnapshot({ ...base, patches }).patches[0]?.status).toBe('agent-reviewed')
    expect(parseSnapshot(snapshot()).patches[0]?.status).toBe('approved')
  })

  it('rejects an invalid review mode', () => {
    const base = snapshot()
    const patches = [base.patches[0], { ...base.patches[1], reviewMode: 'automatic' }]
    expect(() => parseSnapshot({ ...base, patches })).toThrow(/reviewMode/)
  })

  it('rejects an unknown version rather than interpreting it as v1', () => {
    expect(() => parseSnapshot({ ...snapshot(), version: 2 })).toThrow(/version/)
  })

  it('rejects a focus pointing to a patch instead of a thread', () => {
    expect(() => parseSnapshot({ ...snapshot(), focus: '03' })).toThrow(/focus/)
  })

  it('rejects a return trail that loops back to the current focus', () => {
    expect(() => parseSnapshot({ ...snapshot(), returnTo: ['A', 'B'] })).toThrow(/returnTo/)
  })

  it('rejects a batch that purports to authorize a missing patch', () => {
    expect(() => parseSnapshot({ ...snapshot(), batch: { approved: ['05'] } })).toThrow(/batch/)
  })
})

it('approved status cannot coexist with an unapproved current review', () => {
  const base = {
    version: 1,
    focus: null,
    returnTo: [],
    threads: [{ id: 't', title: 'Thread', status: 'active' }],
    patches: [{ id: 'p', title: 'Patch', thread: 't', status: 'approved' }],
  }
  expect(() => parseSnapshot(base)).not.toThrow() // legacy status without a handoff
  const review = {
    state: 'completed',
    handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: 'a'.repeat(40),
    window: 's:1',
    tuicrPath: '/tmp/review.json',
    checks: 'passed',
    next: 'Act',
    outcome: 'changes-requested',
  }
  expect(() => parseSnapshot({ ...base, patches: [{ ...base.patches[0], review }] })).toThrow()
  expect(() =>
    parseSnapshot({
      ...base,
      patches: [{ ...base.patches[0], review: { ...review, outcome: 'approved' } }],
    })
  ).not.toThrow()
})
