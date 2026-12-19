import { describe, expect, it } from 'vitest'
import { parseSnapshot } from '../model.js'

function snapshot() {
  return {
    version: 1,
    focus: 'B',
    returnTo: ['A'],
    threads: [
      { id: 'A', title: 'Build tracker', status: 'ready', next: 'Review model' },
      { id: 'B', title: 'Review notepad', status: 'active', raisedDuring: 'A' },
    ],
    patches: [
      { id: '03', thread: 'A', title: 'Model', status: 'done' },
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

  it('accepts optional review choice and grouping without changing authorization', () => {
    const base = snapshot()
    const patches = [
      { ...base.patches[0], reviewMode: 'agent' as const, standalone: false, companions: ['04'] },
      { ...base.patches[1], reviewMode: 'human' as const, standalone: true },
    ]
    const parsed = parseSnapshot({ ...base, patches, batch: undefined })
    expect(parsed.patches[0]).toMatchObject({ reviewMode: 'agent', companions: ['04'] })
    expect(parsed.patches[1]).toMatchObject({ reviewMode: 'human', standalone: true })
    expect(parsed.patches[0]?.status).toBe('done')
  })

  it('keeps companion grouping separate from dependency cycle detection', () => {
    const base = snapshot()
    const patches = [
      { ...base.patches[0], companions: ['04'] },
      { ...base.patches[1], companions: ['03'] },
    ]
    expect(() => parseSnapshot({ ...base, patches })).not.toThrow()
  })

  it('rejects legacy statuses at the strict snapshot boundary', () => {
    const base = snapshot()
    for (const status of ['planned', 'planning', 'implementing', 'approved']) {
      expect(() =>
        parseSnapshot({ ...base, patches: [{ ...base.patches[0], status }, base.patches[1]] })
      ).toThrow()
      expect(() =>
        parseSnapshot({ ...base, threads: [{ ...base.threads[0], status }, base.threads[1]] })
      ).toThrow()
    }
  })

  it('accepts the same six statuses for threads and patches', () => {
    const base = snapshot()
    for (const status of ['ready', 'active', 'waiting', 'blocked', 'parked', 'done']) {
      const parsed = parseSnapshot({
        ...base,
        threads: [{ ...base.threads[0], status }, base.threads[1]],
        patches: [{ ...base.patches[0], status }, base.patches[1]],
      })
      expect(parsed.threads[0].status).toBe(status)
      expect(parsed.patches[0].status).toBe(status)
    }
  })

  it('requires waiting when a patch needs human attention', () => {
    const base = snapshot()
    expect(() =>
      parseSnapshot({
        ...base,
        patches: [{ ...base.patches[0], needsHuman: true }, base.patches[1]],
      })
    ).toThrow(/needsHuman/)
    expect(
      parseSnapshot({
        ...base,
        patches: [{ ...base.patches[0], status: 'waiting', needsHuman: true }, base.patches[1]],
      }).patches[0].needsHuman,
    ).toBe(true)
  })

  it('accepts a shared dependency without mistaking it for a cycle', () => {
    const base = snapshot()
    const patches = [
      base.patches[0],
      base.patches[1],
      { id: '05', thread: 'A', title: 'CLI', status: 'ready', dependsOn: ['03', '04'] },
    ]
    expect(parseSnapshot({ ...base, patches }).patches).toHaveLength(3)
  })

  describe('error handling', () => {
    it('rejects a patch with a numeric ID', () => {
      const base = snapshot()
      const patches = [base.patches[0], { ...base.patches[1], id: 4 }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/patches\.1\.id/)
    })

    it('rejects a patch with a duplicate ID', () => {
      const base = snapshot()
      const patches = [base.patches[0], { ...base.patches[1], id: 'A' }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/duplicate ID/i)
    })

    it('rejects a patch with a missing owner', () => {
      const base = snapshot()
      const patches = [base.patches[0], { ...base.patches[1], thread: 'C' }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/unknown thread/i)
    })

    it('rejects a patch with a merge state', () => {
      const base = snapshot()
      const patches = [base.patches[0], { ...base.patches[1], status: 'merged' }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/patches\.1\.status/)
    })

    it('rejects a patch with a missing prerequisite', () => {
      const base = snapshot()
      const patches = [base.patches[0], { ...base.patches[1], dependsOn: ['02'] }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/unknown dependency/i)
    })

    it('rejects a patch with a self dependency', () => {
      const base = snapshot()
      const patches = [base.patches[0], { ...base.patches[1], dependsOn: ['04'] }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/dependency cycle/i)
    })

    it('rejects a patch with a self parent', () => {
      const base = snapshot()
      const patches = [base.patches[0], { ...base.patches[1], parent: '04' }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/parent cycle/i)
    })

    it('rejects a patch with a multiline status note', () => {
      const base = snapshot()
      const patches = [base.patches[0], {
        ...base.patches[1],
        statusNote: 'First line\nSecond line',
      }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/statusNote/)
    })

    it('rejects an unknown companion', () => {
      const base = snapshot()
      const patches = [base.patches[0], {
        ...base.patches[1],
        companions: ['99'],
        standalone: false,
      }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/invalid companion/i)
    })

    it('rejects a self companion', () => {
      const base = snapshot()
      const patches = [base.patches[0], {
        ...base.patches[1],
        companions: ['04'],
        standalone: false,
      }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/invalid companion/i)
    })

    it('rejects a duplicate companion', () => {
      const base = snapshot()
      const patches = [base.patches[0], {
        ...base.patches[1],
        companions: ['03', '03'],
        standalone: false,
      }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/invalid companion/i)
    })

    it('rejects companions on a standalone patch', () => {
      const base = snapshot()
      const patches = [base.patches[0], {
        ...base.patches[1],
        companions: ['03'],
        standalone: true,
      }]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/standalone/i)
    })

    it('rejects a multi-node dependency cycle', () => {
      const base = snapshot()
      const patches = [
        { ...base.patches[0], dependsOn: ['04'] },
        base.patches[1],
      ]
      expect(() => parseSnapshot({ ...base, patches })).toThrow(/dependency cycle/i)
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

    it('done cannot coexist with an unapproved current review', () => {
      const base = {
        version: 1,
        focus: null,
        returnTo: [],
        threads: [{ id: 't', title: 'Thread', status: 'active' }],
        patches: [{ id: 'p', title: 'Patch', thread: 't', status: 'done' }],
      }
      expect(() => parseSnapshot(base)).not.toThrow()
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
  })
})
