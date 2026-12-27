import { expect, test } from 'vitest'
import { renderWorkspace } from '../extensions/workspace-ui.js'

const report: Parameters<typeof renderWorkspace>[0] = {
  repo: '/repo',
  agents: [
    {
      id: '12345678-1234-1234-1234-123456789abc',
      role: 'primary',
      activity: 'busy',
      items: [{ id: '01', title: 'Fix\u001b[31m', status: 'active' }],
    },
    {
      id: 'worker',
      role: 'worker',
      activity: 'idle',
      parent: '12345678-1234-1234-1234-123456789abc',
      items: [],
    },
  ],
  worktrees: [{ path: '/repo', branch: 'main' }],
  branches: ['feature', 'other'],
  attention: ['Needs\nattention'],
}

test('renders nested agents, sanitizes controls, and keeps attention before compact branch inventory', () => {
  const text = renderWorkspace(report, 120)
  expect(text).toContain('12345678 · primary')
  expect(text).toContain('  worker · worker')
  expect(text).toContain('● 01 Fix\\u{1B}[31m [active]')
  expect(text).toContain('Needs\\u{A}attention')
  expect(text.indexOf('Attention')).toBeLessThan(text.indexOf('Unchecked-out branches: 2'))
  expect(text).not.toContain('feature')
  expect(renderWorkspace(report, 120, true)).toContain('feature')
})

test('workspace refresh timer is stopped on modal disposal', async () => {
  const { vi } = await import('vitest')
  const { showTrackerModal } = await import('../extensions/modal.js')
  vi.useFakeTimers()
  try {
    let component: { dispose(): void } | undefined
    let close!: () => void
    const refresh = vi.fn(async () => {})
    const ctx = {
      ui: {
        custom: (
          factory: (tui: never, theme: never, keys: never, done: () => void) => { dispose(): void },
        ) =>
          new Promise<void>(resolve => {
            close = resolve
            component = factory(
              { requestRender() {}, terminal: { rows: 24 } } as never,
              {} as never,
              {} as never,
              resolve,
            )
          }),
      },
    }
    const opened = showTrackerModal(ctx as never, () => '', refresh)
    await vi.advanceTimersByTimeAsync(2000)
    expect(refresh).toHaveBeenCalledTimes(1)
    component!.dispose()
    await vi.advanceTimersByTimeAsync(4000)
    expect(refresh).toHaveBeenCalledTimes(1)
    close()
    await opened
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

test('groups agents by their longest matching worktree without pulling children across trees', () => {
  const text = renderWorkspace(
    {
      ...report,
      agents: [
        { id: 'parent', role: 'primary', activity: 'busy', cwd: '/repo/src', items: [] },
        {
          id: 'child',
          role: 'worker',
          activity: 'idle',
          parent: 'parent',
          cwd: '/repo/nested/src',
          items: [],
        },
        {
          id: 'outside',
          role: 'worker',
          activity: 'idle',
          parent: 'parent',
          cwd: '/elsewhere',
          items: [],
        },
        { id: 'prefix', role: 'worker', activity: 'idle', cwd: '/repository', items: [] },
      ],
      worktrees: [{ path: '/repo' }, { path: '/repo/nested' }],
    },
    200,
    true,
  )
  const [root, nested, other] = text.split(/Worktree: \/repo(?:\/nested)?\n|Other agents\n/).slice(
    1,
  )
  expect(root).toContain('parent ·')
  expect(root).not.toContain('child ·')
  expect(nested).toContain('child · worker · parent parent')
  expect(other).toContain('outside ·')
  expect(other).toContain('prefix ·')
  expect(other).toContain('cwd /elsewhere')
  expect(
    renderWorkspace({
      ...report,
      agents: [{
        id: 'child',
        role: 'worker',
        activity: 'idle',
        parent: 'parent',
        cwd: '/elsewhere',
        items: [],
      }],
    }, 200),
  ).toContain('parent parent · cwd /elsewhere')
})

test('modal warns when refresh fails and clears the warning after recovery', async () => {
  const { vi } = await import('vitest')
  const { showTrackerModal } = await import('../extensions/modal.js')
  vi.useFakeTimers()
  try {
    let component!: { render(width: number): string[]; dispose(): void }
    let close!: () => void
    const refresh = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const ctx = {
      ui: {
        custom: (
          factory: (tui: never, theme: never, keys: never, done: () => void) => typeof component,
        ) =>
          new Promise<void>(resolve => {
            close = resolve
            component = factory(
              { requestRender() {}, terminal: { rows: 24 } } as never,
              { fg: (_color: string, text: string) => text } as never,
              {} as never,
              resolve,
            )
          }),
      },
    }
    const opened = showTrackerModal(ctx as never, () => 'snapshot', refresh)
    await vi.advanceTimersByTimeAsync(2000)
    expect(component.render(80).join('\n')).toContain('Refresh failed; showing stale data')
    await vi.advanceTimersByTimeAsync(2000)
    expect(component.render(80).join('\n')).not.toContain('Refresh failed')
    component.dispose()
    close()
    await opened
  } finally {
    vi.useRealTimers()
  }
})

test('default view summarizes groups and worktrees without repeating known checkout paths', () => {
  const text = renderWorkspace({
    ...report,
    agents: [
      {
        id: 'attached',
        role: 'primary',
        activity: 'busy',
        group: 'alpha',
        branch: 'main',
        cwd: '/repo/src',
        items: [],
      },
      { id: 'detached', role: 'worker', activity: 'idle', cwd: '/detached', items: [] },
    ],
  }, 200)
  expect(text).toContain('Groups: alpha · Agents: 2 · Worktrees: 1')
  expect(text).toContain('branch main')
  expect(text).not.toContain('cwd /repo/src')
  expect(text).toContain('cwd /detached')
  expect(text).toContain('--by worktree')
  expect(text).not.toContain('Worktree: /repo')
})

test('does not place an agent with an unknown branch under a surviving attached parent worktree', () => {
  const text = renderWorkspace(
    {
      ...report,
      agents: [{
        id: 'removed',
        role: 'worker',
        activity: 'idle',
        cwd: '/repo/removed',
        items: [],
      }],
    },
    200,
    true,
  )
  const [tree, other] = text.split('Other agents')
  expect(tree).toContain('Worktree: /repo (main)')
  expect(tree).not.toContain('removed ·')
  expect(other).toContain('removed · worker · cwd /repo/removed')
})
