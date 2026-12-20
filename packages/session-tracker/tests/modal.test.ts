import type { ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import { expect, test } from 'vitest'
import { showTrackerModal } from '../extensions/modal.js'

test('overlay scrolls through content and closes on escape', async () => {
  let closed = false
  let renders = 0
  const ctx = {
    ui: {
      custom: async (
        factory: (
          tui: { requestRender: () => void },
          theme: { fg: (color: string, text: string) => string },
          keys: object,
          done: () => void,
        ) => { render: (width: number) => string[]; handleInput: (data: string) => void },
        options: { overlay: boolean },
      ) => {
        expect(options.overlay).toBe(true)
        const component = factory(
          { requestRender: () => renders++ },
          { fg: (_color: string, text: string) => text },
          {},
          () => {
            closed = true
          },
        )
        expect(component.render(30).join('\n')).toContain('line-0')
        expect(component.render(30).join('\n')).not.toContain('line-99')
        component.handleInput('\x1b[F') // End
        expect(component.render(30).join('\n')).toContain('line-99')
        expect(renders).toBe(1)
        component.handleInput('\x1b')
        expect(closed).toBe(true)
      },
    },
  } as unknown as ExtensionCommandContext
  await showTrackerModal(ctx, () => Array.from({ length: 100 }, (_, i) => `line-${i}`).join('\n'))
})
