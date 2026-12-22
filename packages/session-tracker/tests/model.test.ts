import { describe, expect, it } from 'vitest'
import { parseSnapshot } from '../src/model.js'

function snapshot() {
  return {
    version: 2,
    focus: 'B',
    returnTo: ['A'],
    threads: [
      { id: 'A', title: 'Build tracker', status: 'ready', next: 'Review model' },
      { id: 'B', title: 'Review notepad', status: 'active', raisedDuring: 'A' },
    ],
    workItems: [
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
  }
}

describe('parseSnapshot', () => {
  it('preserves IDs, the focus return point, and Markdown anchors', () => {
    const parsed = parseSnapshot(snapshot())
    expect(parsed.focus).toBe('B')
    expect(parsed.returnTo).toEqual(['A'])
    expect(parsed.workItems[1]).toMatchObject({
      id: '04',
      statusNote: 'Storage has no CLI yet.',
      references: ['DISCOVERY.md#storage'],
      dependsOn: ['03'],
    })
  })

  it('accepts optional review choice and grouping', () => {
    const base = snapshot()
    const workItems = [
      { ...base.workItems[0], reviewMode: 'agent' as const, standalone: false, companions: ['04'] },
      { ...base.workItems[1], reviewMode: 'human' as const, standalone: true },
    ]
    const parsed = parseSnapshot({ ...base, workItems })
    expect(parsed.workItems[0]).toMatchObject({ reviewMode: 'agent', companions: ['04'] })
    expect(parsed.workItems[1]).toMatchObject({ reviewMode: 'human', standalone: true })
    expect(parsed.workItems[0]?.status).toBe('done')
  })

  it('keeps companion grouping separate from dependency cycle detection', () => {
    const base = snapshot()
    const workItems = [
      { ...base.workItems[0], companions: ['04'] },
      { ...base.workItems[1], companions: ['03'] },
    ]
    expect(() => parseSnapshot({ ...base, workItems })).not.toThrow()
  })

  it('rejects legacy statuses at the strict snapshot boundary', () => {
    const base = snapshot()
    for (const status of ['planned', 'planning', 'implementing', 'approved']) {
      expect(() =>
        parseSnapshot({ ...base, workItems: [{ ...base.workItems[0], status }, base.workItems[1]] })
      ).toThrow()
      expect(() =>
        parseSnapshot({ ...base, threads: [{ ...base.threads[0], status }, base.threads[1]] })
      ).toThrow()
    }
  })

  it('accepts the same six statuses for threads and workItems', () => {
    const base = snapshot()
    for (const status of ['ready', 'active', 'waiting', 'blocked', 'parked', 'done']) {
      const parsed = parseSnapshot({
        ...base,
        threads: [{ ...base.threads[0], status }, base.threads[1]],
        workItems: [{ ...base.workItems[0], status }, base.workItems[1]],
      })
      expect(parsed.threads[0].status).toBe(status)
      expect(parsed.workItems[0].status).toBe(status)
    }
  })

  it('requires waiting when a workItem needs human attention', () => {
    const base = snapshot()
    expect(() =>
      parseSnapshot({
        ...base,
        workItems: [{ ...base.workItems[0], needsHuman: true }, base.workItems[1]],
      })
    ).toThrow(/needsHuman/)
    expect(
      parseSnapshot({
        ...base,
        workItems: [
          { ...base.workItems[0], status: 'waiting', needsHuman: true },
          base.workItems[1],
        ],
      }).workItems[0].needsHuman,
    ).toBe(true)
  })

  it('accepts a shared dependency without mistaking it for a cycle', () => {
    const base = snapshot()
    const workItems = [
      base.workItems[0],
      base.workItems[1],
      { id: '05', thread: 'A', title: 'CLI', status: 'ready', dependsOn: ['03', '04'] },
    ]
    expect(parseSnapshot({ ...base, workItems }).workItems).toHaveLength(3)
  })

  describe('error handling', () => {
    it('rejects a workItem with a numeric ID', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], id: 4 }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/workItems\.1\.id/)
    })

    it('rejects a workItem with a duplicate ID', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], id: 'A' }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/duplicate ID/i)
    })

    it('rejects a workItem with a missing owner', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], thread: 'C' }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/unknown thread/i)
    })

    it('rejects a workItem with a merge state', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], status: 'merged' }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/workItems\.1\.status/)
    })

    it('rejects a workItem with a missing prerequisite', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], dependsOn: ['02'] }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/unknown dependency/i)
    })

    it('rejects a workItem with a self dependency', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], dependsOn: ['04'] }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/dependency cycle/i)
    })

    it('rejects a workItem with a self parent', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], parent: '04' }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/parent cycle/i)
    })

    it('rejects a workItem with a multiline status note', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], {
        ...base.workItems[1],
        statusNote: 'First line\nSecond line',
      }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/statusNote/)
    })

    it('rejects an unknown companion', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], {
        ...base.workItems[1],
        companions: ['99'],
        standalone: false,
      }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/invalid companion/i)
    })

    it('rejects a self companion', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], {
        ...base.workItems[1],
        companions: ['04'],
        standalone: false,
      }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/invalid companion/i)
    })

    it('rejects a duplicate companion', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], {
        ...base.workItems[1],
        companions: ['03', '03'],
        standalone: false,
      }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/invalid companion/i)
    })

    it('rejects companions on a standalone workItem', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], {
        ...base.workItems[1],
        companions: ['03'],
        standalone: true,
      }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/standalone/i)
    })

    it('rejects a multi-node dependency cycle', () => {
      const base = snapshot()
      const workItems = [
        { ...base.workItems[0], dependsOn: ['04'] },
        base.workItems[1],
      ]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/dependency cycle/i)
    })

    it('rejects an invalid review mode', () => {
      const base = snapshot()
      const workItems = [base.workItems[0], { ...base.workItems[1], reviewMode: 'automatic' }]
      expect(() => parseSnapshot({ ...base, workItems })).toThrow(/reviewMode/)
    })

    it('rejects an unknown version rather than interpreting it as v2', () => {
      expect(() => parseSnapshot({ ...snapshot(), version: 3 })).toThrow(/version/)
    })

    it('rejects a focus pointing to a workItem instead of a thread', () => {
      expect(() => parseSnapshot({ ...snapshot(), focus: '03' })).toThrow(/focus/)
    })

    it('rejects a return trail that loops back to the current focus', () => {
      expect(() => parseSnapshot({ ...snapshot(), returnTo: ['A', 'B'] })).toThrow(/returnTo/)
    })

    it('rejects batch metadata on new snapshots', () => {
      expect(() => parseSnapshot({ ...snapshot(), batch: { approved: ['05'] } })).toThrow(/batch/)
    })

    it('done cannot coexist with an unapproved current review', () => {
      const base = {
        version: 2,
        focus: null,
        returnTo: [],
        threads: [{ id: 't', title: 'Thread', status: 'active' }],
        workItems: [{ id: 'p', title: 'WorkItem', thread: 't', status: 'done' }],
      }
      expect(() => parseSnapshot(base)).not.toThrow()
      const review = {
        state: 'completed',
        handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
        worktree: '/tmp/worktree',
        branch: 'feature',
        revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
        window: 's:1',
        lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
        checks: 'passed',
        next: 'Act',
        outcome: 'changes-requested',
      }
      expect(() => parseSnapshot({ ...base, workItems: [{ ...base.workItems[0], review }] }))
        .toThrow()
      expect(() =>
        parseSnapshot({
          ...base,
          workItems: [{ ...base.workItems[0], review: { ...review, outcome: 'approved' } }],
        })
      ).not.toThrow()
    })
  })
})
