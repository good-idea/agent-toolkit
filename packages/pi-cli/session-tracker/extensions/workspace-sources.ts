import { execFile } from 'node:child_process'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

export type Source = { agentDir: string; mailRoot: string; cwd: string; sessionId: string }
type Session = {
  id: string
  cwd?: string
  name?: string
  activity?: 'busy' | 'idle'
  parent?: string
  root?: string
  delegationId?: string
  finished?: boolean
}
const exec = promisify(execFile)
const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)
const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await exec('git', ['-C', cwd, ...args], { maxBuffer: 8 * 1024 * 1024 })).stdout
}
async function directory(path: string): Promise<string[]> {
  try {
    const s = await lstat(path)
    if (
      !s.isDirectory() || s.isSymbolicLink() || (process.getuid && s.uid !== process.getuid())
      || (s.mode & 0o022)
    ) return []
    return await readdir(path)
  } catch {
    return []
  }
}
async function read(path: string, firstLine = false): Promise<string | undefined> {
  try {
    const s = await lstat(path)
    if (
      !s.isFile() || s.isSymbolicLink() || s.nlink !== 1
      || (process.getuid && s.uid !== process.getuid()) || (s.mode & 0o022)
      || (!firstLine && s.size > 4 * 1024 * 1024)
    ) return
    const file = await open(path, 'r')
    try {
      const buf = Buffer.alloc(firstLine ? Math.min(s.size, 4096) : s.size)
      const { bytesRead } = await file.read(buf, 0, buf.length, 0)
      const text = buf.subarray(0, bytesRead).toString('utf8')
      if (!firstLine) return text
      const end = text.indexOf('\n')
      return end < 0 && s.size > bytesRead ? undefined : text.slice(0, end < 0 ? undefined : end)
    } finally {
      await file.close()
    }
  } catch {
    return
  }
}
async function json(path: string, firstLine = false): Promise<Record<string, unknown>> {
  try {
    return object(JSON.parse((await read(path, firstLine)) ?? ''))
  } catch {
    return {}
  }
}
function within(path: string, base: string): boolean {
  const rel = relative(base, path)
  return rel === '' || (!rel.startsWith('..' + '/') && rel !== '..' && !isAbsolute(rel))
}
function alive(pid: unknown): boolean {
  if (!Number.isSafeInteger(pid) || (pid as number) <= 0) return false
  try {
    process.kill(pid as number, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

export async function discover(
  source: Source,
): Promise<
  {
    repo: string
    worktrees: { path: string; branch?: string }[]
    branches: string[]
    sessions: Session[]
    warnings: string[]
  }
> {
  const repo = await realpath(
    resolve(source.cwd, (await git(source.cwd, 'rev-parse', '--git-common-dir')).trim()),
  )
  const raw = await git(source.cwd, 'worktree', 'list', '--porcelain', '-z')
  const worktrees: { path: string; branch?: string }[] = []
  let current: { path: string; branch?: string } | undefined
  for (const field of raw.split('\0')) {
    if (field.startsWith('worktree ')) {
      current = { path: await realpath(field.slice(9)).catch(() => resolve(field.slice(9))) }
      worktrees.push(current)
    } else if (field.startsWith('branch refs/heads/') && current) current.branch = field.slice(18)
  }
  const branches =
    (await git(source.cwd, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/')).split('\n')
      .filter(Boolean)
  const warnings: string[] = []
  const sessions = new Map<string, Session>()
  const merge = (session: Session) =>
    sessions.set(session.id, { ...sessions.get(session.id), ...session })
  const scopeCache = new Map<string, Promise<string | undefined>>()
  async function canonical(cwd: string): Promise<string> {
    return realpath(cwd).catch(() => resolve(cwd))
  }
  async function scoped(cwd: unknown): Promise<string | undefined> {
    if (typeof cwd !== 'string' || !isAbsolute(cwd)) return
    const path = await canonical(cwd)
    let result = scopeCache.get(path)
    if (!result) {
      result = (async () => {
        if (!worktrees.some(w => within(path, w.path))) return
        try {
          return await canonical(
              resolve(path, (await git(path, 'rev-parse', '--git-common-dir')).trim()),
            ) === repo
            ? path
            : undefined
        } catch {
          return
        }
      })()
      scopeCache.set(path, result)
    }
    return result
  }
  merge({ id: source.sessionId, cwd: await canonical(source.cwd) })
  const mail = join(source.mailRoot, 'running')
  const mailSafe = (await directory(source.mailRoot)).includes('running')
  if (!mailSafe) warnings.push('Mail source may be incomplete')
  for (const file of mailSafe ? await directory(mail) : []) {
    if (!file.endsWith('.json')) continue
    const r = await json(join(mail, file))
    if (!validId(r.address) || !Number.isSafeInteger(r.pid) || typeof r.cwd !== 'string') {
      if (!warnings.includes('Mail source may be incomplete')) {
        warnings.push('Mail source may be incomplete')
      }
      continue
    }
    const cwd = alive(r.pid) ? await scoped(r.cwd) : undefined
    if (!cwd) continue
    merge({
      id: r.address,
      cwd,
      ...(str(r.name) ? { name: str(r.name) } : {}),
      ...(r.state === 'busy' || r.state === 'idle' ? { activity: r.state } : {}),
    })
  }
  const tracker = join(source.agentDir, 'session-tracker')
  const tracked = new Set<string>()
  for (const id of await directory(tracker)) {
    if (!validId(id)) continue
    const dir = join(tracker, id)
    const stat = await lstat(dir).catch(() => undefined)
    if (
      !stat?.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077)
      || (process.getuid && stat.uid !== process.getuid())
    ) continue
    const snapshot = await lstat(join(dir, 'snapshot.json')).catch(() => undefined)
    if (
      snapshot?.isFile() && !snapshot.isSymbolicLink() && snapshot.nlink === 1
      && !(snapshot.mode & 0o022) && (!process.getuid || snapshot.uid === process.getuid())
    ) tracked.add(id)
  }
  const sessionRoot = join(source.agentDir, 'sessions')
  for (const project of await directory(sessionRoot)) {
    const dir = join(sessionRoot, project)
    for (const file of await directory(dir)) {
      const id = file.endsWith('.jsonl')
        ? [...tracked].find(candidate => file.endsWith(`_${candidate}.jsonl`))
        : undefined
      if (!id || !tracked.has(id) || sessions.has(id)) continue
      const h = await json(join(dir, file), true)
      const cwd = await scoped(h.cwd)
      if (h.type === 'session' && h.id === id && cwd) merge({ id, cwd })
    }
  }
  const trees = join(source.agentDir, 'squire', 'trees')
  const squireSafe = (await directory(source.agentDir)).includes('squire')
    && (await directory(join(source.agentDir, 'squire'))).includes('trees')
  if (!squireSafe) warnings.push('Squire source may be incomplete')
  for (const file of squireSafe ? await directory(trees) : []) {
    if (!file.endsWith('.json')) continue
    const tree = await json(join(trees, file))
    if (
      (tree.version !== undefined && tree.version !== 2) || !validId(tree.root)
      || !Array.isArray(tree.entries)
    ) {
      if (!warnings.includes('Squire source may be incomplete')) {
        warnings.push('Squire source may be incomplete')
      }
      continue
    }
    const relevant = sessions.has(tree.root) || tree.entries.some((entry: unknown) => {
      const id = object(entry).sessionId
      return validId(id) && sessions.has(id)
    })
    for (const value of tree.entries) {
      const e = object(value), identity = object(e.identity), launch = object(e.launch)
      if (!validId(e.sessionId) || !validId(e.id)) {
        if (!warnings.includes('Squire source may be incomplete')) {
          warnings.push('Squire source may be incomplete')
        }
        continue
      }
      const rawCwd = str(e.cwd)
      const recorded = object(object(object(e.workspace).git).identity).commonDir
      const recordedRepo = typeof recorded === 'string' && isAbsolute(recorded)
        ? await canonical(recorded)
        : undefined
      const matchesRecorded = recordedRepo === repo
      const cwd = rawCwd ? await canonical(rawCwd) : undefined
      const missing = cwd && !(await lstat(cwd).catch(() => undefined))
      const known = matchesRecorded
        || (recordedRepo === undefined
          && (sessions.has(e.sessionId) || (cwd && await scoped(cwd))
            || (relevant && missing && identity.root === tree.root)))
      if (!known) continue
      const previous = sessions.get(e.sessionId)
      merge({
        id: e.sessionId,
        ...(cwd && !previous?.activity && e.sessionId !== source.sessionId ? { cwd } : {}),
        ...(str(launch.name) ? { name: str(launch.name) } : {}),
        ...(validId(identity.parent) ? { parent: identity.parent } : {}),
        ...(validId(identity.root) ? { root: identity.root } : {}),
        delegationId: e.id,
        ...(typeof e.finished === 'boolean'
          ? { finished: previous?.activity ? false : e.finished }
          : {}),
      })
    }
  }
  return { repo, worktrees, branches, sessions: [...sessions.values()], warnings }
}
