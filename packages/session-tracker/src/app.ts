import { applyCommand, type MutationCommand } from './commands.js'
import type { Snapshot } from './model.js'
import { statusReport, type StatusView } from './report.js'
import { SNAPSHOT_VERSION } from './schema.js'
import { validateIdentity } from './session.js'
import { createSessionStore } from './store.js'

export type SessionIdentity = { root: string; sessionId: string }
export type TrackerOperation =
  | MutationCommand
  | { type: 'init'; reason?: string; reference?: string }
  | { type: 'show' }
  | { type: 'status'; view: StatusView }

/*
 * Execute shared tracker operations with mutations protected by the store lock.
 */
export function executeTracker(
  command: Extract<TrackerOperation, { type: 'status' }>,
  session: SessionIdentity,
): Promise<ReturnType<typeof statusReport>>
export function executeTracker(
  command: Exclude<TrackerOperation, { type: 'status' }>,
  session: SessionIdentity,
): Promise<Snapshot>
export function executeTracker(
  command: TrackerOperation,
  session: SessionIdentity,
): Promise<Snapshot | ReturnType<typeof statusReport>>
export async function executeTracker(
  command: TrackerOperation,
  session: SessionIdentity,
): Promise<Snapshot | ReturnType<typeof statusReport>> {
  await validateIdentity(session)
  const store = createSessionStore(session.root, session.sessionId)
  if (command.type === 'show') return (await store.read()).snapshot
  if (command.type === 'status') return statusReport((await store.read()).snapshot, command.view)
  if (command.type === 'init') {
    const empty: Snapshot = {
      version: SNAPSHOT_VERSION,
      focus: null,
      returnTo: [],
      threads: [],
      workItems: [],
    }
    const { reason, reference } = command
    return (await store.init(empty, {
      type: 'init',
      ...(reason !== undefined ? { reason } : {}),
      ...(reference !== undefined ? { reference } : {}),
    })).snapshot
  }
  return (await store.update(snapshot => applyCommand(snapshot, command))).snapshot
}
