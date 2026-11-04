import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { scopedModelIds } from './list-available-models.js'

/**
 * Thin adapter for the current subagent tool. Remove or adapt this file when
 * switching extensions. It validates requested models, not internal overrides.
 */
export default function subagentModelGuard(pi: ExtensionAPI) {
  pi.on('tool_call', (event, ctx) => {
    if (event.toolName !== 'subagent') return
    const model = event.input.model
    if (typeof model !== 'string' || !scopedModelIds(ctx).includes(model)) {
      return {
        block: true,
        reason:
          'Sub-agent dispatch requires an explicit exact provider/model-id from list_available_models. Missing, fuzzy, unscoped, or unavailable models are blocked, including on resume. If the list is empty, ask the user to configure scope/credentials.',
      }
    }
  })
}
