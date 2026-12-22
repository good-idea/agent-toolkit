import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { matchesKey } from '@earendil-works/pi-tui'
import { type CollectionEntry, collectUsage } from '../src/core/collect.ts'
import { discoverProviders, type RegistryLike } from '../src/core/discover.ts'
import { adapters, fallbackUrls } from '../src/providers/index.ts'
import { renderPanel, type ThemeLike } from '../src/ui/render.ts'

const SPINNER_INTERVAL_MS = 100

export default function(pi: ExtensionAPI) {
  pi.registerCommand('usage', {
    description: 'Show usage/limits for authorized model providers',
    handler: async (_args, ctx) => {
      const providers = await discoverProviders(ctx.modelRegistry as unknown as RegistryLike)
      const controller = new AbortController()

      await ctx.ui.custom<void>(
        (tui, theme, _keybindings, done) => {
          let entries: CollectionEntry[] = []
          let finished = false
          let frame = 0
          let closed = false

          const timer = setInterval(() => {
            if (finished) return
            frame += 1
            tui.requestRender()
          }, SPINNER_INTERVAL_MS)

          const close = () => {
            if (closed) return
            closed = true
            clearInterval(timer)
            controller.abort()
            done(undefined)
          }

          void collectUsage({
            providers,
            adapters,
            fallbackUrls,
            signal: controller.signal,
            exec: (command, args) => pi.exec(command, args, { signal: controller.signal }),
            onUpdate: (next) => {
              entries = [...next]
              tui.requestRender()
            },
          })
            .catch(() => undefined)
            .finally(() => {
              finished = true
              clearInterval(timer)
              tui.requestRender()
            })

          return {
            render: (width: number) =>
              renderPanel({
                entries,
                theme: theme as unknown as ThemeLike,
                width,
                frame,
                now: Date.now(),
                finished,
              }),
            invalidate: () => {},
            handleInput: (data: string) => {
              if (
                matchesKey(data, 'escape') || matchesKey(data, 'enter')
                || matchesKey(data, 'ctrl+c') || data === 'q'
              ) {
                close()
                return
              }
              tui.requestRender()
            },
          }
        },
        {
          overlay: true,
          overlayOptions: {
            width: '80%',
            minWidth: 48,
            maxHeight: '85%',
            anchor: 'center',
          },
        },
      )
    },
  })
}
