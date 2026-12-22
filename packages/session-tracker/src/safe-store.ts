import { validateIdentity } from './session.js'
import { createSessionStore as privateStore } from './store.js'

/** Validate the explicit identity before each filesystem operation. */
export function createSessionStore(
  root: string,
  sessionId: string,
  options: { lockTimeoutMs?: number } = {},
) {
  const store = privateStore(root, sessionId, options)
  return {
    read: async (...args: Parameters<typeof store.read>) => {
      await validateIdentity({ root, sessionId })
      return store.read(...args)
    },
    clear: async (...args: Parameters<typeof store.clear>) => {
      await validateIdentity({ root, sessionId })
      return store.clear(...args)
    },
  }
}
