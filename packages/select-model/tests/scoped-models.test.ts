import type {
  ExtensionAPI,
  ExtensionHandler,
  ExtensionToolContext,
  ToolCallEvent,
  ToolCallEventResult,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent'
import type { TSchema } from 'typebox'
import { describe, expect, it } from 'vitest'
import listAvailableModels, { scopedModelIds } from '../extensions/list-available-models.js'
import subagentModelGuard from '../extensions/subagent-model-guard.js'

// These extensions only read provider/id at the registry boundary. Keep the
// available array live so credential changes do not require a new context.
function context(scoped: string[], available: string[]): ExtensionToolContext {
  const model = (id: string) => {
    const slash = id.indexOf('/')
    return { provider: id.slice(0, slash), id: id.slice(slash + 1) }
  }
  return {
    scopedModels: scoped.map((id) => ({ model: model(id) })),
    modelRegistry: { getAvailable: () => available.map(model) },
  } as unknown as ExtensionToolContext
}

type ModelTool = ToolDefinition<TSchema, unknown, unknown>
type Guard = ExtensionHandler<ToolCallEvent, ToolCallEventResult>

function modelTool(): ModelTool {
  const tools = new Map<string, ModelTool>()
  listAvailableModels({
    registerTool: (definition: ModelTool) => {
      tools.set(definition.name, definition)
    },
    registerCommand: () => {},
  } as unknown as ExtensionAPI)
  const tool = tools.get('list_available_models')
  if (!tool) throw new Error('list_available_models was not registered')
  return tool
}

function textOutput(
  result: Awaited<ReturnType<ModelTool['execute']>>,
): unknown {
  const block = result.content[0]
  if (block?.type !== 'text') throw new Error('Expected text tool output')
  return JSON.parse(block.text)
}

function guard(): Guard {
  const handlers = new Map<string, Guard>()
  subagentModelGuard({
    on: (event: string, handler: Guard) => {
      handlers.set(event, handler)
      return () => {}
    },
  } as unknown as ExtensionAPI)
  const handler = handlers.get('tool_call')
  if (!handler) throw new Error('tool_call handler was not registered')
  return handler
}

function toolCall(
  input: Record<string, unknown>,
  toolName = 'subagent',
): ToolCallEvent {
  return { type: 'tool_call', toolCallId: 'call-1', toolName, input }
}

describe('scoped model discovery', () => {
  it('intersects authentication and scope without confusing same-named providers or nested IDs', () => {
    const ctx = context(
      [
        'gateway/family/model',
        'bridge/shared',
        'missing/shared',
        'bridge/shared',
      ],
      [
        'other/shared',
        'bridge/shared',
        'gateway/family/model',
        'other/unscoped',
      ],
    )
    expect(scopedModelIds(ctx)).toEqual([
      'bridge/shared',
      'gateway/family/model',
    ])
  })

  it('never broadens an empty scope to authenticated models', () => {
    expect(scopedModelIds(context([], ['provider/model']))).toEqual([])
  })

  it('returns live structured and text output after credentials or scope change', async () => {
    const tool = modelTool()
    const available = ['provider/first', 'provider/second', 'other/first']
    const ctx = context(['provider/first', 'missing/first'], available)
    const first = await tool.execute('1', {}, undefined, undefined, ctx)
    expect(first.structuredContent).toEqual({ models: [{ id: 'provider/first', tier: null }] })
    expect(textOutput(first)).toEqual({ models: [{ id: 'provider/first', tier: null }] })

    // Scope stays unchanged: another provider's credentials cannot keep
    // provider/first available after its own credentials disappear.
    available.splice(0, 1)
    const second = await tool.execute('2', {}, undefined, undefined, ctx)
    expect(second.structuredContent).toEqual({ models: [] })
    expect(textOutput(second)).toEqual({ models: [] })

    ctx.scopedModels = context(['provider/second'], []).scopedModels
    const third = await tool.execute('3', {}, undefined, undefined, ctx)
    expect(third.structuredContent).toEqual({ models: [{ id: 'provider/second', tier: null }] })
    expect(textOutput(third)).toEqual({ models: [{ id: 'provider/second', tier: null }] })
  })
})

describe('subagent requested-model guard', () => {
  it.each([
    undefined,
    'model',
    'other/model',
    'provider/unscoped',
    'missing/model',
  ])(
    'blocks missing, fuzzy, unscoped or unauthenticated model %s, also on resume',
    async (model) => {
      const ctx = context(
        ['provider/model', 'missing/model'],
        ['provider/model', 'provider/unscoped', 'other/model'],
      )
      expect(
        await guard()(toolCall({ model, resume: 'existing-agent' }), ctx),
      ).toMatchObject({ block: true })
    },
  )

  it('allows exact live IDs on dispatch and resume, but blocks after credential or scope removal', async () => {
    const handler = guard()
    const available = ['provider/model', 'other/model']
    const ctx = context(['provider/model'], available)
    const dispatch = toolCall({ model: 'provider/model' })
    const resume = toolCall({
      model: 'provider/model',
      resume: 'existing-agent',
    })
    expect(await handler(dispatch, ctx)).toBeUndefined()
    expect(await handler(resume, ctx)).toBeUndefined()

    available.splice(0, 1)
    expect(await handler(dispatch, ctx)).toMatchObject({ block: true })
    expect(await handler(resume, ctx)).toMatchObject({ block: true })

    available.push('provider/model')
    expect(await handler(resume, ctx)).toBeUndefined()
    ctx.scopedModels = []
    expect(await handler(dispatch, ctx)).toMatchObject({ block: true })
    expect(await handler(resume, ctx)).toMatchObject({ block: true })
  })

  it('does not constrain unrelated tools', async () => {
    expect(
      await guard()(toolCall({}, 'another_tool'), context([], [])),
    ).toBeUndefined()
  })
})
