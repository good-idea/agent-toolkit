import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import listAvailableModels from './list-available-models.js'
import subagentModelGuard from './subagent-model-guard.js'

export default function selectModel(pi: ExtensionAPI) {
  listAvailableModels(pi)
  subagentModelGuard(pi)
}
