import type { ExtensionCommandContext, Theme } from '@earendil-works/pi-coding-agent'
import { matchesKey, ScrollView, truncateToWidth, visibleWidth } from '@earendil-works/pi-tui'

/** A bounded, scrollable overlay; content is reflowed on resize. */
export async function showTrackerModal(
  ctx: ExtensionCommandContext,
  content: (width: number, theme: Theme) => string,
  refresh?: () => Promise<void>,
): Promise<void> {
  let timer: ReturnType<typeof setInterval> | undefined
  let closed = false
  let pending = false
  let stale = false
  try {
    await ctx.ui.custom<void>((tui, theme, _keys, done) => {
      if (refresh) {
        timer = setInterval(async () => {
          if (pending || closed) return
          pending = true
          try {
            await refresh()
            stale = false
          } catch {
            stale = true
          } finally {
            pending = false
            if (!closed) tui.requestRender()
          }
        }, 2000)
        timer.unref?.()
      }
      const view = new ScrollView({
        invalidate() {},
        render: width => content(width, theme).split('\n'),
      }, { overscroll: 'contain', scrollbar: 'hidden' })
      return {
        dispose() {
          closed = true
          if (timer) clearInterval(timer)
        },
        invalidate() {
          view.invalidate()
        },
        render(width: number) {
          const inner = Math.max(1, width - 4)
          const lines = view.render(inner)
          const page = Math.max(1, Math.floor(tui.terminal.rows * 0.95) - 3 - (stale ? 1 : 0))
          view.updateLayout(lines.length, page, () => tui.requestRender())
          const border = (s: string) => theme.fg('muted', s)
          const row = (s: string) => {
            const text = truncateToWidth(s, inner, '')
            return border('│ ') + text + ' '.repeat(Math.max(0, inner - visibleWidth(text)))
              + border(' │')
          }
          return [
            border(`┌${'─'.repeat(inner + 2)}┐`),
            ...lines.slice(view.scrollTop, view.scrollTop + page).map(row),
            ...(stale ? [row(theme.fg('warning', 'Refresh failed; showing stale data'))] : []),
            row(theme.fg('muted', '↑↓ scroll · PgUp/PgDn · Esc close')),
            border(`└${'─'.repeat(inner + 2)}┘`),
          ].map(line => truncateToWidth(line, width, ''))
        },
        handleMouse(event) {
          if (event.type !== 'wheel') return
          view.scrollBy(event.wheelDelta ?? 0)
          // Consume even at the edges so Pi doesn't scroll the transcript behind us.
          return { handled: true, render: false }
        },
        handleInput(data: string) {
          if (matchesKey(data, 'escape') || matchesKey(data, 'return') || data === 'q') {
            done()
            return
          }
          if (matchesKey(data, 'up')) view.scrollBy(-1)
          else if (matchesKey(data, 'down')) view.scrollBy(1)
          else if (matchesKey(data, 'pageUp')) view.scrollBy(-view.viewportHeight)
          else if (matchesKey(data, 'pageDown')) view.scrollBy(view.viewportHeight)
          else if (matchesKey(data, 'home')) view.scrollToStart()
          else if (matchesKey(data, 'end')) view.scrollToEnd()
        },
      }
    }, { overlay: true, overlayOptions: { width: '95%', maxHeight: '95%' } })
  } finally {
    closed = true
    if (timer) clearInterval(timer)
  }
}
