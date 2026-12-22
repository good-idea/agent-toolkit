import { lstat, readdir, realpath } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'

/* Validate the storage path before it is used. */
async function statIfPresent(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/* Resolve the existing prefix, including symlinks, before appending a missing suffix. */
async function resolvedPath(path: string): Promise<string> {
  const absolute = resolve(path)
  const suffix: string[] = []
  let current = absolute
  while (!(await statIfPresent(current))) {
    const parent = dirname(current)
    if (parent === current) throw new Error('Cannot resolve storage path')
    suffix.unshift(current.slice(parent.length).replace(/^\/+/, ''))
    current = parent
  }
  return resolve(await realpath(current), ...suffix)
}

/* Validate the storage path before it is used. */
async function rejectGitAncestry(path: string): Promise<void> {
  let current = path
  while (true) {
    if (await statIfPresent(join(current, '.git'))) {
      throw new Error('Tracker cannot be stored in a Git checkout')
    }
    const parent = dirname(current)
    if (parent === current) return
    current = parent
  }
}

/* Guard cooperating local paths against obvious replacement, not hostile races. */
async function checkAncestry(path: string): Promise<void> {
  const uid = process.getuid?.()
  if (uid === undefined) throw new Error('Cannot verify storage ownership on this platform')
  let current = path
  while (true) {
    const stat = await statIfPresent(current)
    if (
      stat && (!stat.isDirectory() || (stat.uid !== uid && stat.uid !== 0)
        || ((stat.mode & 0o022) !== 0 && (stat.mode & 0o1000) === 0))
    ) {
      throw new Error(`Unsafe storage ancestry: ${current}`)
    }
    const parent = dirname(current)
    if (parent === current) return
    current = parent
  }
}

/* Validate the storage path before it is used. */
async function checkPrivate(path: string, kind: 'directory' | 'file'): Promise<boolean> {
  const stat = await statIfPresent(path)
  if (!stat) return false
  if (
    stat.isSymbolicLink() || (kind === 'directory' ? !stat.isDirectory() : !stat.isFile())
    || (stat.mode & 0o077) !== 0 || (process.getuid && stat.uid !== process.getuid())
    || (kind === 'file' && stat.nlink !== 1)
  ) {
    throw new Error(`Unsafe tracker ${kind}: ${path}`)
  }
  return true
}

/* Validate the storage path before it is used. */
export async function validateIdentity(
  { root, sessionId }: { root: string; sessionId: string },
): Promise<void> {
  if (!isAbsolute(root)) throw new Error('Tracker root must be absolute')
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(sessionId)) throw new Error('Invalid session ID')
  const session = join(root, sessionId)
  // Check both names: a lexical checkout path must not escape via a symlink either.
  await rejectGitAncestry(resolve(session))
  const resolved = await resolvedPath(session)
  await rejectGitAncestry(resolved)
  await checkAncestry(resolved)
  // A symlink's containing directory must also be safe from replacement.
  let lexical = dirname(resolve(session))
  while (true) {
    await checkAncestry(await resolvedPath(lexical))
    const parent = dirname(lexical)
    if (parent === lexical) break
    lexical = parent
  }
  if (await checkPrivate(root, 'directory')) {
    if (await checkPrivate(session, 'directory')) {
      for (const entry of await readdir(session)) {
        await checkPrivate(join(session, entry), entry === 'session.lock' ? 'directory' : 'file')
      }
    }
  }
}

/* Resolve the current session without consulting the ambient environment. */
export async function resolveSession(
  env: NodeJS.ProcessEnv,
): Promise<{ root: string; sessionId: string }> {
  const sessionId = env.PI_SESSION_ID
  if (!sessionId) throw new Error('PI_SESSION_ID is required')
  const agentDir = env.PI_CODING_AGENT_DIR ?? join(env.HOME || userInfo().homedir, '.pi', 'agent')
  if (!isAbsolute(agentDir)) throw new Error('PI_CODING_AGENT_DIR must be absolute')
  const root = join(agentDir, 'session-tracker')
  await validateIdentity({ root, sessionId })
  return { root, sessionId }
}
