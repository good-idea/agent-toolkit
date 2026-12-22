import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import listAvailableModels from '../src/list-available-models.js'
import subagentModelGuard from '../src/subagent-model-guard.js'

export default function selectModel(pi: ExtensionAPI) {
  listAvailableModels(pi)
  subagentModelGuard(pi)
}
