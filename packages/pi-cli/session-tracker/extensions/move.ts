import type { ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import { createSessionStore, resolveSession } from '@good-idea/session-tracker'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { refreshFooter, trackerEnv } from './context.js'
import { workspaceSource } from './workspace-ui.js'
import { prepareGroupHandoff } from './workspace.js'

// Mail is advisory: a live source anywhere, not just in this Git repository, blocks a move.
async function sourceIsLive(root: string, id: string): Promise<boolean> {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) throw new Error('Invalid session ID')
  const path = join(root, 'running', `${id}.json`)
  try {
    const stat = await lstat(path)
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) return false
    const record = JSON.parse(await readFile(path, 'utf8'))
    if (record.address !== id || !Number.isSafeInteger(record.pid) || record.pid <= 0) return false
    try {
      process.kill(record.pid, 0)
      return true
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'EPERM'
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) {
      return false
    }
    throw error
  }
}

export async function moveTracker(ctx: ExtensionCommandContext, args: string[]): Promise<void> {
  if (
    args.length < 2 || args.length > 3 || args[0] !== '--from' || !args[1]
    || (args.length === 3 && args[2] !== '--apply')
  ) {
    throw new Error('Usage: /tracker move --from <session-id> [--apply]')
  }
  const from = args[1]
  const cwd = ctx.cwd
  const destination = await resolveSession(trackerEnv(ctx))
  const store = createSessionStore(destination.root, from, { lockTimeoutMs: 0 })
  const preview = await store.previewMove(destination.sessionId)
  const summary =
    `Move entire tracker from ${from} to ${destination.sessionId}\nRevision: ${preview.revision}\nThreads: ${preview.snapshot.threads.length}; work items: ${preview.snapshot.workItems.length}; focus: ${
      preview.snapshot.focus ?? 'none'
    }\nScope: snapshot, history, notes and all tracker state. This is a move, not a copy.\nThe original session must be stopped. Worker and review links require re-verification; old worker identities are not current dispatches.`
  if (args.length === 2) {
    ctx.ui.notify(summary, 'info')
    return
  }
  if (!ctx.hasUI) throw new Error('Moving a tracker requires interactive confirmation')
  if (await sourceIsLive(workspaceSource(ctx).mailRoot, from)) {
    throw new Error('Original session is live; stop it before moving')
  }
  const choice = await ctx.ui.select(summary, ['Cancel', 'Move tracker'])
  if (choice !== 'Move tracker') {
    ctx.ui.notify('Tracker move cancelled', 'info')
    return
  }
  const current = await resolveSession(trackerEnv(ctx))
  if (
    ctx.cwd !== cwd || current.root !== destination.root
    || current.sessionId !== destination.sessionId
  ) {
    throw new Error('Session or directory changed during confirmation; nothing moved')
  }
  if (await sourceIsLive(workspaceSource(ctx).mailRoot, from)) {
    throw new Error('Original session is live; stop it before moving')
  }
  let handoff: (() => Promise<boolean>) | undefined
  let workspaceError: unknown
  try {
    handoff = await prepareGroupHandoff(workspaceSource(ctx), from)
  } catch (error) {
    workspaceError = error
  }
  const finalSession = await resolveSession(trackerEnv(ctx))
  if (
    ctx.cwd !== cwd || finalSession.root !== destination.root
    || finalSession.sessionId !== destination.sessionId
  ) {
    throw new Error('Session or directory changed during confirmation; nothing moved')
  }
  if (await sourceIsLive(workspaceSource(ctx).mailRoot, from)) {
    throw new Error('Original session is live; stop it before moving')
  }
  await store.moveTo(destination.sessionId, preview.token)
  ctx.ui.notify(`Moved tracker from ${from} to ${destination.sessionId}`, 'info')
  await refreshFooter(ctx)
  try {
    if (workspaceError) throw workspaceError
    if (await handoff?.()) ctx.ui.notify('Workspace group and responsibility carried over', 'info')
  } catch (error) {
    ctx.ui.notify(
      `Tracker moved, but Workspace handoff failed: ${
        String(error)
      }. Join manually with /tracker workspace join.`,
      'error',
    )
  }
}
