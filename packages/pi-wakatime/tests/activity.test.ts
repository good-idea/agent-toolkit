import { describe, expect, it } from 'vitest'
import { createActivity, type Heartbeat, type Mode, parseMode } from '../extensions/activity.js'

function start(cwd = '/projects/worktree', mode: Mode = 'auto') {
  let elapsed = 0
  const sent: Heartbeat[] = []
  const activity = createActivity(cwd, mode, (heartbeat) => sent.push(heartbeat), {
    elapsed: () => elapsed,
    wall: () => 1_800_000_000_000 + elapsed,
  })
  return { activity, sent, advance: (ms: number) => (elapsed += ms) }
}

describe('session activity', () => {
  it('requires a matching terminal submission and does not label the ensuing agent run human', () => {
    const { activity, sent } = start()
    activity.input({ source: 'interactive', text: 'a CLI startup prompt' })
    expect(sent).toEqual([])

    activity.terminalInput('\r', () => '  a typed prompt ')
    activity.input({ source: 'interactive', text: 'a typed prompt' })
    activity.agentActivity()

    expect(sent).toEqual([
      { cwd: '/projects/worktree', label: 'human', time: 1_800_000_000_000 },
      { cwd: '/projects/worktree', label: 'unknown', time: 1_800_000_000_000 },
    ])
  })

  it('does not mistake RPC, extensions, UI dialogs, or stale/editor-mismatched input for a submission', () => {
    const { activity, sent, advance } = start()
    const enter = () => activity.terminalInput('\r', () => 'draft')
    const idleInput = () => activity.input({ source: 'interactive', text: 'draft' })
    enter()
    activity.input({ source: 'rpc', text: 'draft' })
    idleInput()
    enter()
    activity.input({ source: 'extension', text: 'draft' })
    idleInput()
    enter()
    activity.input({ source: 'interactive', text: 'other text' })
    idleInput()
    enter()
    advance(1001)
    idleInput()
    activity.setWaitingForUi(true)
    enter()
    activity.setWaitingForUi(false)
    idleInput()
    expect(sent).toEqual([])
  })

  it('throttles within each label and records activity immediately after a mode change', () => {
    const { activity, sent, advance } = start()
    activity.agentActivity()
    advance(59_999)
    activity.agentActivity()
    advance(1)
    activity.agentActivity()
    activity.setMode('agent')
    activity.agentActivity()
    activity.setMode('agent')
    activity.agentActivity()
    activity.setMode('human')
    activity.agentActivity()
    activity.setMode('auto')
    activity.agentActivity()
    expect(sent.map(({ label, time }) => [label, time])).toEqual([
      ['unknown', 1_800_000_000_000],
      ['unknown', 1_800_000_060_000],
      ['agent', 1_800_000_060_000],
      ['human', 1_800_000_060_000],
      ['unknown', 1_800_000_060_000],
    ])
  })

  it('keeps modes, throttles, and terminal evidence separate across sessions', () => {
    const first = start('/projects/first', 'agent')
    const second = start('/projects/second')
    first.activity.agentActivity()
    first.activity.terminalInput('\r', () => 'draft')
    second.activity.input({ source: 'interactive', text: 'draft' })
    second.activity.agentActivity()
    const replacement = start('/projects/first')
    replacement.activity.agentActivity()
    expect(first.sent.map((h) => [h.cwd, h.label])).toEqual([['/projects/first', 'agent']])
    expect(second.sent.map((h) => [h.cwd, h.label])).toEqual([['/projects/second', 'unknown']])
    expect(replacement.sent.map((h) => [h.cwd, h.label])).toEqual([['/projects/first', 'unknown']])
  })

  it('rejects ambiguous or misspelled overrides', () => {
    expect(parseMode(true)).toBeUndefined()
    expect(parseMode('agents')).toBeUndefined()
    expect(parseMode('agent')).toBe('agent')
  })
})
