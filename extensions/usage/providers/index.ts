import type { UsageAdapter } from '../core/types.ts'
import { anthropicAdapter, claudeBridgeAdapter } from './anthropic.ts'
import { openaiCodexAdapter } from './openai-codex.ts'

/**
 * Adapter registry. Adding provider support means adding a file here — the
 * core, the collector, and the renderer stay untouched.
 */
export const adapters: UsageAdapter[] = [
  openaiCodexAdapter,
  anthropicAdapter,
  claudeBridgeAdapter,
]

/**
 * Manual check pages for authorized providers that have no adapter yet, so
 * `/usage` still tells you where to look.
 */
export const fallbackUrls: Record<string, string> = {
  'amazon-bedrock': 'https://console.aws.amazon.com/billing/home#/bills',
  'azure-openai-responses':
    'https://portal.azure.com/#view/Microsoft_Azure_ProjectOxford/CognitiveServicesHub',
  'github-copilot': 'https://github.com/settings/copilot/features',
  'vercel-ai-gateway': 'https://vercel.com/dashboard/ai-gateway',
  cerebras: 'https://cloud.cerebras.ai',
  deepseek: 'https://platform.deepseek.com/usage',
  fireworks: 'https://fireworks.ai/account/billing',
  google: 'https://aistudio.google.com/usage',
  groq: 'https://console.groq.com/settings/usage',
  huggingface: 'https://huggingface.co/settings/billing',
  'kimi-coding': 'https://platform.moonshot.ai/console/usage',
  minimax: 'https://platform.minimax.io/user-center/billing',
  mistral: 'https://admin.mistral.ai/plateforme/usage',
  nvidia: 'https://build.nvidia.com',
  opencode: 'https://opencode.ai/workspace',
  'opencode-go': 'https://opencode.ai/workspace',
  openai: 'https://platform.openai.com/usage',
  openrouter: 'https://openrouter.ai/activity',
  together: 'https://api.together.ai/settings/billing',
  xai: 'https://console.x.ai',
  zai: 'https://z.ai/manage-apikey/apikey-list',
}
