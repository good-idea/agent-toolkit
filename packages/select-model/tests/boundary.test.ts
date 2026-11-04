import type {
  ExtensionAPI,
  ExtensionToolContext,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TSchema } from 'typebox'
import { afterEach, beforeEach, expect, it } from 'vitest'
import extension from '../extensions/list-available-models.js'

type Tool = ToolDefinition<TSchema, unknown, unknown>
let dir: string
let prior: string | undefined
beforeEach(() => {
  prior = process.env.PI_CODING_AGENT_DIR
  dir = mkdtempSync(join(tmpdir(), 'tier-boundary-'))
  process.env.PI_CODING_AGENT_DIR = dir
  writeFileSync(join(dir, 'settings.json'), '{}')
})
afterEach(() => {
  if (prior === undefined) delete process.env.PI_CODING_AGENT_DIR
  else process.env.PI_CODING_AGENT_DIR = prior
  rmSync(dir, { recursive: true, force: true })
})
it('registered tool and commands confirm, save, and display fresh scoped tiers', async () => {
  const tools = new Map<string, Tool>()
  const commands = new Map<
    string,
    { handler: (args: string, ctx: ExtensionToolContext) => Promise<void> }
  >()
  extension(
    {
      registerTool: (tool: Tool) => tools.set(tool.name, tool),
      registerCommand: (
        name: string,
        command: { handler: (args: string, ctx: ExtensionToolContext) => Promise<void> },
      ) => commands.set(name, command),
    } as unknown as ExtensionAPI,
  )
  const messages: string[] = []
  let accept = false
  const model = { provider: 'p', id: 'model' }
  const ctx = {
    hasUI: true,
    signal: undefined,
    scopedModels: [{ model }],
    modelRegistry: { getAvailable: () => [model] },
    ui: {
      confirm: async (_title: string, message: string) => {
        messages.push(message)
        return accept
      },
      notify: (message: string) => messages.push(message),
    },
  } as unknown as ExtensionToolContext
  const setter = tools.get('set_model_tier')!
  await expect(setter.execute('1', { id: 'p/model', tier: 'fast' }, undefined, undefined, ctx))
    .rejects.toThrow()
  expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))).toEqual({})
  accept = true
  await setter.execute('2', { id: 'p/model', tier: 'fast' }, undefined, undefined, ctx)
  await commands.get('model-tier')!.handler('p/model balanced', ctx)
  await commands.get('list-available-models')!.handler('', ctx)
  expect(messages.some((message) => message.includes('p/model: fast → balanced'))).toBe(true)
  expect(messages.at(-1)).toContain('p/model: balanced')
  const result = await tools.get('list_available_models')!.execute(
    '3',
    {},
    undefined,
    undefined,
    ctx,
  )
  expect(result.structuredContent).toEqual({ models: [{ id: 'p/model', tier: 'balanced' }] })
})
