import type { ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import { expect, test } from 'vitest'
import { showTrackerModal } from '../extensions/modal.js'

test('wheel and keyboard share a viewport; wheel stays handled at both edges', async () => {
  let closed = false
  let renders = 0
  const ctx = {
    ui: {
      custom: async (
        factory: (
          tui: { terminal: { rows: number }; requestRender: () => void },
          theme: { fg: (color: string, text: string) => string },
          keys: object,
          done: () => void,
        ) => {
          render: (width: number) => string[]
          handleInput: (data: string) => void
          handleMouse: (
            event: { type: string; wheelDelta?: number },
          ) => { handled?: boolean } | undefined
        },
        options: { overlay: boolean },
      ) => {
        expect(options.overlay).toBe(true)
        const component = factory(
          { terminal: { rows: 24 }, requestRender: () => renders++ },
          { fg: (_color: string, text: string) => text },
          {},
          () => {
            closed = true
          },
        )
        expect(component.render(30).join('\n')).toContain('line-0')
        expect(component.render(30).join('\n')).not.toContain('line-99')
        const wheel = (wheelDelta: number) => component.handleMouse({ type: 'wheel', wheelDelta })
        expect(wheel(-3)?.handled).toBe(true)
        expect(wheel(3)?.handled).toBe(true)
        expect(component.render(30)[1]).toContain('line-3 ')
        component.handleInput('\x1b[A') // Up
        expect(component.render(30)[1]).toContain('line-2 ')
        expect(component.handleMouse({ type: 'click' })).toBeUndefined()
        component.handleInput('\x1b[F') // End
        expect(component.render(30).join('\n')).toContain('line-99')
        expect(wheel(5)?.handled).toBe(true)
        expect(component.render(30).join('\n')).toContain('line-99')
        expect(wheel(-1)?.handled).toBe(true)
        expect(component.render(30).join('\n')).not.toContain('line-99')
        expect(renders).toBeGreaterThan(0)
        component.handleInput('\x1b')
        expect(closed).toBe(true)
      },
    },
  } as unknown as ExtensionCommandContext
  await showTrackerModal(ctx, () => Array.from({ length: 100 }, (_, i) => `line-${i}`).join('\n'))
})
