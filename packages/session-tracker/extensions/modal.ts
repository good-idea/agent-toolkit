import type { ExtensionCommandContext, Theme } from '@earendil-works/pi-coding-agent'
import { matchesKey, truncateToWidth, visibleWidth } from '@earendil-works/pi-tui'

/** A bounded, keyboard-scrollable overlay; content is reflowed on resize. */
export async function showTrackerModal(
  ctx: ExtensionCommandContext,
  content: (width: number, theme: Theme) => string,
): Promise<void> {
  await ctx.ui.custom<void>((tui, theme, _keys, done) => {
    let offset = 0
    let lineCount = 0
    let page = 1
    return {
      invalidate() {},
      render(width: number) {
        const inner = Math.max(1, width - 4)
        const lines = content(inner, theme).split('\n')
        lineCount = lines.length
        page = Math.max(1, Math.floor((process.stdout.rows ?? 24) * 0.95) - 3)
        offset = Math.max(0, Math.min(offset, Math.max(0, lineCount - page)))
        const border = (s: string) => theme.fg('muted', s)
        const row = (s: string) => {
          const text = truncateToWidth(s, inner, '')
          return border('│ ') + text + ' '.repeat(Math.max(0, inner - visibleWidth(text)))
            + border(' │')
        }
        return [
          border(`┌${'─'.repeat(inner + 2)}┐`),
          ...lines.slice(offset, offset + page).map(row),
          row(theme.fg('muted', '↑↓ scroll · PgUp/PgDn · Esc close')),
          border(`└${'─'.repeat(inner + 2)}┘`),
        ].map(line => truncateToWidth(line, width, ''))
      },
      handleInput(data: string) {
        if (matchesKey(data, 'escape') || matchesKey(data, 'return') || data === 'q') {
          done()
          return
        }
        if (matchesKey(data, 'up')) offset--
        else if (matchesKey(data, 'down')) offset++
        else if (matchesKey(data, 'pageUp')) offset -= page
        else if (matchesKey(data, 'pageDown')) offset += page
        else if (matchesKey(data, 'home')) offset = 0
        else if (matchesKey(data, 'end')) offset = lineCount
        else return
        offset = Math.max(0, Math.min(offset, Math.max(0, lineCount - page)))
        tui.requestRender()
      },
    }
  }, { overlay: true, overlayOptions: { width: '95%', maxHeight: '95%' } })
}
