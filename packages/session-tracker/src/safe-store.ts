import { validateIdentity } from './session.js'
import { createSessionStore as privateStore } from './store.js'

/** Validate the explicit identity before each filesystem operation. */
export function createSessionStore(
  root: string,
  sessionId: string,
  options: { lockTimeoutMs?: number } = {},
) {
  const store = privateStore(root, sessionId, options)
  const validateMove = async (destinationId: string) => {
    await validateIdentity({ root, sessionId })
    await validateIdentity({ root, sessionId: destinationId })
  }
  return {
    previewMove: (destinationId: string) =>
      store.previewMove(destinationId, () => validateMove(destinationId)),
    moveTo: (destinationId: string, token: string) =>
      store.moveTo(destinationId, token, () => validateMove(destinationId)),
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
