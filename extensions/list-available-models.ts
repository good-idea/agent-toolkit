import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'

// Scope is authorization; registry availability only narrows it.
export function scopedModelIds(
  ctx: Pick<ExtensionContext, 'scopedModels' | 'modelRegistry'>,
): string[] {
  const available = new Set(
    ctx.modelRegistry
      .getAvailable()
      .map((model) => `${model.provider}/${model.id}`),
  )
  return [
    ...new Set(
      ctx.scopedModels.map(({ model }) => `${model.provider}/${model.id}`),
    ),
  ]
    .filter((id) => available.has(id))
    .sort()
}

export default function listAvailableModels(pi: ExtensionAPI) {
  pi.registerTool({
    name: 'list_available_models',
    label: 'Scoped models',
    description:
      'List live scoped chat models with available credentials, as exact provider/model-id strings. Empty means no eligible models; never fall back to the full registry.',
    promptGuidelines: [
      'Call list_available_models before selecting a sub-agent model. Use an exact returned ID, not a fuzzy name.',
    ],
    parameters: Type.Object({}),
    outputSchema: Type.Object({ models: Type.Array(Type.String()) }),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async execute(_id, _params, _signal, _onUpdate, ctx) {
      const result = { models: scopedModelIds(ctx) }
      return {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        details: result,
        structuredContent: result,
      }
    },
  })

  pi.registerCommand('list-available-models', {
    description: 'List scoped models with available credentials as full provider/model IDs.',
    handler: async (_args, ctx) => {
      const ids = scopedModelIds(ctx)
      ctx.ui.notify(
        ids.length
          ? ids.join('\n')
          : 'No eligible scoped models. Configure /scoped-models and provider credentials.',
        'info',
      )
    },
  })
}
