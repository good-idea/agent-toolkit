import type { InputEvent } from '@earendil-works/pi-coding-agent'
import { createHash } from 'node:crypto'

const ENTER = new Set(['\r', '\x1b[13u', '\x1b[13;1u', '\x1b[13;1:1u'])

export type Label = 'human' | 'agent' | 'unknown'
export type Mode = 'auto' | 'human' | 'agent'

export interface Heartbeat {
  cwd: string
  label: Label
  /** Wall clock at the event, not at CLI delivery. */
  time: number
}

export function parseMode(value: unknown): Mode | undefined {
  if (value === 'auto' || value === 'human' || value === 'agent') return value
}

function fingerprint(text: string) {
  return createHash('sha256').update(text.trim()).digest('hex')
}

export function createActivity(
  cwd: string,
  initialMode: Mode,
  send: (heartbeat: Heartbeat) => void,
  clock = { elapsed: () => performance.now(), wall: () => Date.now() },
) {
  let mode = initialMode
  let submission: { fingerprint: string; at: number } | undefined
  let waitingForUi = false
  const lastSent = new Map<Label, number>()

  function record(automatic: Label) {
    const label = mode === 'auto' ? automatic : mode
    const now = clock.elapsed()
    const last = lastSent.get(label)
    if (last !== undefined && now - last < 60_000) return
    lastSent.set(label, now)
    send({ cwd, label, time: clock.wall() })
  }

  return {
    get mode() {
      return mode
    },
    setMode(next: Mode) {
      if (mode === next) return
      mode = next
      submission = undefined
      lastSent.clear()
    },
    terminalInput(key: string, editorText: () => string) {
      submission = undefined
      // Default Enter in a legacy terminal or with the Kitty keyboard protocol.
      if (waitingForUi || !ENTER.has(key)) return
      const text = editorText()
      if (text.trim()) submission = { fingerprint: fingerprint(text), at: clock.elapsed() }
    },
    setWaitingForUi(waiting: boolean) {
      waitingForUi = waiting
      submission = undefined
    },
    input(event: Pick<InputEvent, 'source' | 'text'>) {
      // Pi also uses the interactive source for startup prompts. Require a recent,
      // matching editor submission; consume it once even if the input was ambiguous.
      const observed = submission
      submission = undefined
      if (
        event.source === 'interactive' && observed && clock.elapsed() - observed.at <= 1000
        && observed.fingerprint === fingerprint(event.text)
      ) {
        record('human')
      }
    },
    agentActivity() {
      record('unknown')
    },
  }
}
