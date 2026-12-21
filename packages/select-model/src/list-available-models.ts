import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'
import { assignTier, isTier, readTiers } from './tiers.js'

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
      'List live scoped authenticated models as exact provider/model-id IDs and configured tiers. A null tier is unknown; ask the user and offer set_model_tier. Never infer a tier from a name.',
    promptGuidelines: [
      'Call list_available_models before selecting a sub-agent model if you do not already have its result from this session. Reuse that result and pass an exact returned ID. Refresh only if dispatch rejects a previously listed ID as invalid or unavailable.',
    ],
    parameters: Type.Object({}),
    outputSchema: Type.Object({
      models: Type.Array(
        Type.Object({
          id: Type.String(),
          tier: Type.Union([
            Type.Literal('fast'),
            Type.Literal('balanced'),
            Type.Literal('flagship'),
            Type.Literal('mega'),
            Type.Null(),
          ]),
        }),
      ),
    }),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async execute(_id, _params, _signal, _onUpdate, ctx) {
      const tiers = readTiers()
      const result = { models: scopedModelIds(ctx).map((id) => ({ id, tier: tiers[id] ?? null })) }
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
      const tiers = readTiers()
      ctx.ui.notify(
        ids.length
          ? ids.map((id) => `${id}: ${tiers[id] ?? 'unknown'}`).join('\n')
          : 'No eligible scoped models. Configure /scoped-models and provider credentials.',
        'info',
      )
    },
  })
  pi.registerTool({
    name: 'set_model_tier',
    label: 'Set model tier',
    description:
      'Request interactive approval to set a global exact provider/model-id tier. Assignment does not approve use.',
    parameters: Type.Object({
      id: Type.String(),
      tier: Type.Union([
        Type.Literal('fast'),
        Type.Literal('balanced'),
        Type.Literal('flagship'),
        Type.Literal('mega'),
      ]),
    }),
    async execute(_id, params, signal, _update, ctx) {
      await assignTier(params.id, params.tier, ctx, signal)
      return {
        content: [{
          type: 'text',
          text: `Saved ${params.id}: ${params.tier}. This does not approve use.`,
        }],
        details: {},
      }
    },
  })
  pi.registerCommand('model-tier', {
    description:
      'Set a global model tier after confirmation: /model-tier <provider/model-id> <tier>',
    handler: async (args, ctx) => {
      const [id, tier, extra] = args.trim().split(/\s+/)
      try {
        if (!id || !isTier(tier) || extra) {
          throw new Error('Usage: /model-tier <provider/model-id> <fast|balanced|flagship|mega>')
        }
        await assignTier(id, tier, ctx, ctx.signal)
        ctx.ui.notify(`Saved ${id}: ${tier}. This does not approve use.`, 'info')
      } catch (error) {
        ctx.ui.notify(error instanceof Error ? error.message : 'Unable to set tier.', 'error')
      }
    },
  })
}
