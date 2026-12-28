import { createSessionStore, validateIdentity } from '@good-idea/session-tracker'
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { discover, type Source } from './workspace-sources.js'

const git = promisify(execFile)
const intentSchema = z.strictObject({
  path: z.string().refine(isAbsolute),
  branch: z.string().min(1),
  target: z.string().min(1),
})
const groupSchema = z.strictObject({ group: z.string(), responsibility: z.string().optional() })
type Intent = z.infer<typeof intentSchema>
type Group = z.infer<typeof groupSchema>
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const identity = (source: Source, repo: string) => ({
  root: join(source.agentDir, 'workspace'),
  sessionId: hash(repo),
})
const metadataPath = (source: Source, repo: string, kind: string, key: string) =>
  join(identity(source, repo).root, hash(repo), `${kind}-${hash(key)}.json`)
async function readMetadata<T>(
  source: Source,
  repo: string,
  kind: string,
  key: string,
  schema: z.ZodType<T>,
): Promise<T | undefined> {
  try {
    return schema.parse(JSON.parse(await readFile(metadataPath(source, repo, kind, key), 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}
async function saveMetadata(
  source: Source,
  repo: string,
  kind: string,
  key: string,
  data: unknown,
) {
  const location = identity(source, repo)
  await validateIdentity(location)
  await mkdir(location.root, { mode: 0o700, recursive: true })
  await mkdir(join(location.root, location.sessionId), { mode: 0o700, recursive: true })
  await validateIdentity(location)
  const path = metadataPath(source, repo, kind, key)
  const temporary = `${path}.${randomUUID()}.tmp`
  await writeFile(temporary, JSON.stringify(data), { mode: 0o600, flag: 'wx' })
  await rename(temporary, path)
}
const inside = (cwd: string | undefined, path: string) => {
  if (!cwd) return false
  const rel = relative(resolve(path), resolve(cwd))
  return rel === '' || (!rel.startsWith('..' + '/') && rel !== '..' && !rel.startsWith('/'))
}

const treeFor = <T extends { path: string }>(cwd: string | undefined, trees: T[]) =>
  trees.filter(w => inside(cwd, w.path)).sort((a, b) => b.path.length - a.path.length)[0]
const intentKey = (parent: string, delegation: string) => JSON.stringify([parent, delegation])

export async function joinGroup(source: Source, group: string, responsibility?: string) {
  const found = await discover(source)
  const session = found.sessions.find(s => s.id === source.sessionId)
  if (session?.parent) throw new Error('Only a primary session can join a group')
  await saveMetadata(
    source,
    found.repo,
    'group',
    source.sessionId,
    groupSchema.parse({
      group: group.trim(),
      responsibility: group.trim() ? responsibility : undefined,
    }),
  )
}

export async function recordIntent(source: Source, delegationId: string, target: string) {
  const found = await discover(source)
  const child = found.sessions.find(s =>
    s.parent === source.sessionId && s.delegationId === delegationId
  )
  if (!child?.cwd) throw new Error('Intent requires a direct dispatch with a checkout')
  const tree = treeFor(child.cwd, found.worktrees)
  // Dispatch checkouts must be explicit roots; a removed nested checkout must not resolve to its parent.
  if (!tree || resolve(child.cwd) !== resolve(tree.path) || !tree.branch) {
    throw new Error('Dispatch checkout must be a current attached worktree root')
  }
  if (!found.branches.includes(target)) throw new Error('Target must be a local branch')
  const parent = found.sessions.find(s => s.id === source.sessionId)
  const parentTree = treeFor(parent?.cwd ?? source.cwd, found.worktrees)
  if (tree.path === found.worktrees[0]?.path || tree.path === parentTree?.path) {
    throw new Error('Dispatch checkout must differ from the main and parent checkouts')
  }
  if (tree.branch === target) throw new Error('Dispatch branch must differ from target')
  await saveMetadata(
    source,
    found.repo,
    'intent',
    intentKey(source.sessionId, delegationId),
    intentSchema.parse({ path: tree.path, branch: tree.branch, target }),
  )
}

export async function workspace(source: Source, options: { group?: string; self?: boolean } = {}) {
  const found = await discover(source)
  const sessions = new Map(found.sessions.map(s => [s.id, s]))
  if (!sessions.has(source.sessionId)) {
    sessions.set(source.sessionId, { id: source.sessionId, cwd: source.cwd })
  }
  const relevant = new Set(sessions.keys())
  const missingCwds = new Set<string>()
  for (const session of sessions.values()) {
    if (!session.cwd) continue
    try {
      await lstat(session.cwd)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') missingCwds.add(session.id)
      else throw error
    }
  }
  const groups = new Map<string, Group>()
  const intents = new Map<string, Intent>()
  const attention: string[] = options.group || options.self ? [] : [...found.warnings]
  const primaryOf = (id: string) => {
    const seen = new Set<string>()
    while (sessions.get(id)?.parent && !seen.has(id)) {
      seen.add(id)
      id = sessions.get(id)!.parent!
    }
    return id
  }
  let metadataAvailable = true
  try {
    await validateIdentity(identity(source, found.repo))
  } catch (error) {
    metadataAvailable = false
    attention.push(`Workspace metadata unavailable: ${String(error)}`)
  }
  if (metadataAvailable) {
    const primaryIds = new Set([...sessions.keys()].map(primaryOf))
    for (const id of primaryIds) {
      try {
        const group = await readMetadata(source, found.repo, 'group', id, groupSchema)
        if (group?.group) groups.set(id, group)
      } catch (error) {
        attention.push(`Workspace group ${id}: ${String(error)}`)
      }
    }
    for (const session of sessions.values()) {
      if (session.parent && session.delegationId) {
        try {
          const intent = await readMetadata(
            source,
            found.repo,
            'intent',
            intentKey(session.parent, session.delegationId),
            intentSchema,
          )
          if (intent) intents.set(session.id, intent)
        } catch (error) {
          attention.push(`Workspace intent ${session.id}: ${String(error)}`)
        }
      }
    }
  }
  const trackerErrors = new Map<string, string>()
  type Item = { id: string; title: string; status: string }
  const items = new Map<string, Item[]>()
  const focuses = new Map<string, string>()
  for (const id of relevant) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) continue
    const root = join(source.agentDir, 'session-tracker')
    try {
      await lstat(join(root, id))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      trackerErrors.set(id, `Tracker ${id}: ${String(error)}`)
      continue
    }
    try {
      const { snapshot } = await createSessionStore(root, id, { lockTimeoutMs: 0 }).read()
      if (snapshot.focus) {
        focuses.set(
          id,
          [...snapshot.threads, ...snapshot.workItems].find(item => item.id === snapshot.focus)
            ?.title ?? snapshot.focus,
        )
      }
      items.set(id, [
        ...(items.get(id) ?? []),
        ...snapshot.workItems.filter(i => i.status === 'active').map(({ id, title, status }) => ({
          id,
          title,
          status,
        })),
      ])
      for (const item of snapshot.workItems) {
        const worker = item.worker
        const session = worker && sessions.get(worker.sessionId)
        if (worker && session?.delegationId === worker.delegationId && session.parent === id) {
          const list = items.get(worker.sessionId) ?? []
          list.push({ id: item.id, title: item.title, status: item.status })
          items.set(worker.sessionId, list)
        }
      }
    } catch (error) {
      trackerErrors.set(id, `Tracker ${id}: ${String(error)}`)
    }
  }
  const all = [...sessions.values()].filter(s => relevant.has(s.id)).map(s => {
    const primary = primaryOf(s.id)
    const meta = groups.get(primary)
    const intent = intents.get(s.id)
    const tree = missingCwds.has(s.id) || (intent && !found.worktrees.some(w =>
        w.path === intent.path
      ))
      ? undefined
      : treeFor(s.cwd, found.worktrees)
    const hasChildren = [...sessions.values()].some(c => c.parent === s.id)
    return {
      id: s.id,
      name: s.parent ? s.name : meta?.responsibility || s.name,
      role: s.parent ? 'worker' : hasChildren || meta?.group ? 'primary' : 'independent',
      group: meta?.group,
      parent: s.parent,
      root: s.root,
      delegationId: s.delegationId,
      activity: s.activity ?? (s.finished ? 'finished' : 'unknown'),
      cwd: s.cwd,
      checkoutPath: tree?.path,
      branch: tree?.branch,
      target: intent?.target,
      focus: focuses.get(s.id),
      items: items.get(s.id) ?? [],
      intent,
      finished: s.finished,
    }
  })
  const selected = all.filter(a =>
    (!options.self || a.id === source.sessionId) && (!options.group || a.group === options.group)
  )
  const trees = options.self || options.group
    ? found.worktrees.filter(w => selected.some(a => a.checkoutPath === w.path))
    : found.worktrees
  for (const a of selected) {
    const trackerError = trackerErrors.get(a.id)
    if (trackerError) attention.push(trackerError)
    if (a.intent) {
      const tree = found.worktrees.find(w => w.path === a.intent!.path)
      if (!tree) attention.push(`${a.id}: intended worktree missing: ${a.intent.path}`)
      else if (tree.branch !== a.intent.branch || !inside(a.cwd, tree.path)) {
        attention.push(`${a.id}: intended checkout changed`)
      }
      if (
        a.finished && tree && tree.branch === a.intent.branch
        && resolve(a.cwd ?? '') === resolve(tree.path)
        && tree.path !== found.worktrees[0]?.path && tree.branch !== a.intent.target
        && tree.branch !== 'main' && tree.branch !== 'master'
        && !all.some(other =>
          other.id !== a.id && (other.activity === 'busy' || other.activity === 'idle')
          && other.checkoutPath === tree.path
        )
        && a.activity !== 'busy' && a.activity !== 'idle'
      ) {
        try {
          await git('git', [
            '-C',
            tree.path,
            'merge-base',
            '--is-ancestor',
            `refs/heads/${a.intent.branch}`,
            `refs/heads/${a.intent.target}`,
          ])
          attention.push(`${a.id}: possible cleanup candidate (finished and merged): ${tree.path}`)
        } catch { /* not merged or ancestry unavailable */ }
      }
    }
    if (a.finished && a.items.some(item => item.status === 'active')) {
      attention.push(`${a.id}: finished worker has active work`)
    }
    if (!a.activity || a.activity === 'unknown') attention.push(`${a.id}: stale or offline session`)
  }
  for (const tree of trees) {
    const users = selected.filter(a => a.checkoutPath === tree.path && a.activity === 'busy')
    if (users.length > 1) {
      attention.push(`${tree.path}: shared busy checkout (${users.map(a => a.id).join(', ')})`)
    }
    if (!all.some(a => a.checkoutPath === tree.path)) {
      attention.push(`${tree.path}: unattached worktree`)
    }
  }
  return {
    repo: found.repo,
    agents: selected.map((
      { intent: _intent, finished: _finished, checkoutPath: _checkoutPath, ...agent },
    ) => agent),
    worktrees: trees,
    branches: found.branches.filter(b =>
      !found.worktrees.some(w => w.branch === b)
      && (!(options.group || options.self)
        || selected.some(a => a.intent?.branch === b || a.target === b))
    ),
    attention,
  }
}

/** Pi-facing overview: retain actionable workers and their ancestry, but hide quiet history. */
export async function workspaceOverview(
  source: Source,
  options: { group?: string; self?: boolean; all?: boolean } = {},
) {
  const report = await workspace(source, options)
  if (options.all) return { ...report, hiddenFinished: 0 }
  const visible = new Set(
    report.agents.filter(a =>
      a.id === source.sessionId || a.role !== 'worker' || a.activity !== 'finished'
      || a.target || a.items.some(item => item.status !== 'done')
    ).map(a => a.id),
  )
  let changed = true
  while (changed) {
    changed = false
    for (const agent of report.agents) {
      if (
        !visible.has(agent.id)
        && report.agents.some(child => child.parent === agent.id && visible.has(child.id))
      ) {
        visible.add(agent.id)
        changed = true
      }
    }
  }
  const hidden = report.agents.filter(a => !visible.has(a.id))
  return {
    ...report,
    agents: report.agents.filter(a => visible.has(a.id)),
    attention: report.attention.filter(message =>
      !hidden.some(a => message.startsWith(`${a.id}: `) || message.startsWith(`Tracker ${a.id}: `))
    ),
    hiddenFinished: hidden.length,
    historyHint: hidden.length
      ? 'Use --all or {all: true} to include finished worker history.'
      : undefined,
  }
}

export function briefWorkspace(report: Awaited<ReturnType<typeof workspaceOverview>>) {
  const { worktrees, branches, ...overview } = report
  return { ...overview, inventory: { worktrees: worktrees.length, branches: branches.length } }
}

/** Prepare a same-repository group handoff; never overwrite an explicit destination choice. */
export async function prepareGroupHandoff(source: Source, from: string) {
  let repo: string
  try {
    const result = await git('git', ['rev-parse', '--git-common-dir'], { cwd: source.cwd })
    repo = await realpath(resolve(source.cwd, result.stdout.trim()))
  } catch (error) {
    if ((error as { code?: unknown }).code === 128) return async () => false
    throw error
  }
  await validateIdentity(identity(source, repo))
  const group = await readMetadata(source, repo, 'group', from, groupSchema)
  if (!group?.group) return async () => false
  return async () => {
    const location = identity(source, repo)
    await validateIdentity(location)
    await mkdir(join(location.root, location.sessionId), { recursive: true, mode: 0o700 })
    await validateIdentity(location)
    try {
      await writeFile(
        metadataPath(source, repo, 'group', source.sessionId),
        JSON.stringify(group),
        {
          mode: 0o600,
          flag: 'wx',
        },
      )
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
      throw error
    }
  }
}
