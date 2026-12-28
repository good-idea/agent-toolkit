import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { createTmuxBadge } from '../extensions/tmux-badge.js'

test('ignores environments outside tmux and invalid pane IDs', () => {
  expect(createTmuxBadge({ TMUX_PANE: '%0' })).toBeUndefined()
  expect(createTmuxBadge({ TMUX: '/tmp/tmux,1,0', TMUX_PANE: '0' })).toBeUndefined()
})

test.skipIf(spawnSync('tmux', ['-V']).status !== 0)(
  'publishes to the owning window, allows expired leases to be taken over, and clears only its own badge',
  async () => {
    const directory = mkdtempSync(join(tmpdir(), 'tracker-tmux-'))
    const socket = join(directory, 'socket')
    // Isolated, detached test server: never target the user's server or clients.
    const tmux = (...args: string[]) =>
      execFileSync('tmux', ['-S', socket, ...args], { encoding: 'utf8', timeout: 3_000 }).trim()
    const badges: NonNullable<ReturnType<typeof createTmuxBadge>>[] = []
    try {
      const [window, pane] = tmux(
        '-f',
        '/dev/null',
        'new-session',
        '-d',
        '-P',
        '-F',
        '#{window_id} #{pane_id}',
        '-s',
        'badge-test',
        'sleep 30',
      ).split(' ') as [string, string]
      const split = tmux('split-window', '-d', '-P', '-F', '#{pane_id}', '-t', pane, 'sleep 30')
      const otherWindow = tmux('new-window', '-P', '-F', '#{window_id}', 'sleep 30')
      const option = (name: string, target = window) =>
        tmux('show-options', '-wvq', '-t', target, `@pi-tracker-${name}`)
      const badge = (target: string) => {
        const publisher = createTmuxBadge({ TMUX: `${socket},1,0`, TMUX_PANE: target })
        if (!publisher) throw new Error('Isolated tmux pane did not resolve')
        badges.push(publisher)
        return publisher
      }

      const first = badge(pane)
      await first.set('active')
      expect(option('state')).toBe('active')
      expect(option('state', otherWindow)).toBe('')
      await first.set('waiting')
      expect(option('state')).toBe('waiting')
      await first.set('active')
      expect(option('state')).toBe('active')
      const originalOwner = option('owner')
      expect(Number(option('until'))).toBeGreaterThan(Date.now() / 1_000)

      const contender = badge(split)
      await contender.set('waiting')
      await contender.close()
      expect(option('state')).toBe('active')
      expect(option('owner')).toBe(originalOwner)

      tmux('set-option', '-w', '-t', window, '@pi-tracker-until', '1')
      const replacement = badge(split)
      replacement.set('blocked')
      await vi.waitFor(() => expect(option('state')).toBe('blocked'))
      expect(option('owner')).not.toBe(originalOwner)
      await first.close()
      expect(option('state')).toBe('blocked')
      await replacement.close()
      expect(option('state')).toBe('')
      expect(option('until')).toBe('')
      expect(option('owner')).toBe('')
    } finally {
      await Promise.all(badges.map(badge => badge.close()))
      spawnSync('tmux', ['-S', socket, 'kill-server'], { timeout: 3_000 })
      rmSync(directory, { force: true, recursive: true })
    }
  },
  10_000,
)
