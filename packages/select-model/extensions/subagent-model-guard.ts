import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { scopedModelIds } from './list-available-models.js'

// Check the requested model, not Squire's internal routing or tier approval.
export default function subagentModelGuard(pi: ExtensionAPI) {
  pi.on('tool_call', (event, ctx) => {
    if (
      event.toolName !== 'delegate'
      && event.toolName !== 'delegation_resume'
      && event.toolName !== 'delegation_fork'
    ) return
    const model = event.input.model
    if (typeof model !== 'string' || !scopedModelIds(ctx).includes(model)) {
      return {
        block: true,
        reason:
          'Squire dispatch requires an explicit exact provider/model-id from list_available_models. Missing, fuzzy, unscoped, or unavailable models are blocked, including on resume and fork. If the list is empty, ask the user to configure scope/credentials.',
      }
    }
  })
}
