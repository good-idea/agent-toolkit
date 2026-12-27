import { type ExtensionContext, getAgentDir } from '@earendil-works/pi-coding-agent'
import { wrapTextWithAnsi } from '@earendil-works/pi-tui'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, sep } from 'node:path'
import type { Source } from './workspace-sources.js'

export function workspaceSource(ctx: ExtensionContext): Source {
  const own = process.env.PI_SESSION_MAIL_ROOT
  const state = process.env.XDG_STATE_HOME
  const mailRoot = own !== undefined && isAbsolute(own) ? own : join(
    state !== undefined && isAbsolute(state) ? state : join(homedir(), '.local', 'state'),
    'pi-session-mail',
  )
  return {
    agentDir: getAgentDir(),
    mailRoot,
    cwd: ctx.cwd,
    sessionId: ctx.sessionManager.getSessionId(),
  }
}

type Report = {
  repo: string
  agents: {
    id: string
    name?: string
    role: string
    group?: string
    parent?: string
    root?: string
    delegationId?: string
    activity: string
    cwd?: string
    branch?: string
    target?: string
    focus?: string
    items: { id: string; title: string; status: string }[]
  }[]
  worktrees: { path: string; branch?: string }[]
  branches: string[]
  attention: string[]
}
const safe = (value: string) =>
  Array.from(
    value,
    c =>
      /[\p{C}\p{Zl}\p{Zp}]/u.test(c) ? `\\u{${c.codePointAt(0)!.toString(16).toUpperCase()}}` : c,
  ).join('')
const short = (value: string) => value.length > 12 ? value.slice(0, 8) : value

export function renderWorkspace(report: Report, width: number, byWorktree = false): string {
  const groups = [...new Set(report.agents.flatMap(agent => agent.group ? [agent.group] : []))]
  const lines: string[] = [
    'Workspace',
    `Groups: ${
      groups.length ? groups.map(safe).join(', ') : 'none'
    } · Agents: ${report.agents.length} · Worktrees: ${report.worktrees.length}`,
    `Repository: ${safe(report.repo)}`,
  ]
  const seen = new Set<string>()
  const draw = (agent: Report['agents'][number], depth: number) => {
    if (seen.has(agent.id)) return
    seen.add(agent.id)
    const fields = [
      agent.name,
      agent.role,
      agent.group && `group ${agent.group}`,
      agent.parent && `parent ${short(agent.parent)}`,
      agent.branch ? undefined : agent.cwd && `cwd ${agent.cwd}`,
      agent.activity,
      agent.branch && `branch ${agent.branch}`,
      agent.target && `target ${agent.target}`,
      agent.focus && `focus ${agent.focus}`,
    ].filter(Boolean).map(x => safe(x!))
    lines.push(`${'  '.repeat(Math.min(depth, 8))}${safe(short(agent.id))} · ${fields.join(' · ')}`)
    for (const item of agent.items) {
      lines.push(
        `${'  '.repeat(Math.min(depth + 1, 9))}● ${safe(item.id)} ${safe(item.title)} [${
          safe(item.status)
        }]`,
      )
    }
    if (!byWorktree) {
      for (const child of report.agents.filter(a => a.parent === agent.id)) draw(child, depth + 1)
    }
  }
  if (byWorktree) {
    const treeFor = (cwd: string | undefined) => {
      if (!cwd) return undefined
      return report.worktrees.filter(tree => {
        const path = relative(tree.path, cwd)
        return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
      }).sort((a, b) => b.path.length - a.path.length)[0]
    }
    for (const tree of report.worktrees) {
      lines.push(`Worktree: ${safe(tree.path)}${tree.branch ? ` (${safe(tree.branch)})` : ''}`)
      for (
        const agent of report.agents.filter(a =>
          treeFor(a.cwd) === tree && (a.branch !== undefined || tree.branch === undefined)
        )
      ) draw(agent, 1)
    }
    lines.push('Other agents')
  } else lines.push('Agents')
  for (
    const agent of report.agents.filter(a =>
      !a.parent || !report.agents.some(p => p.id === a.parent)
    )
  ) draw(agent, 0)
  for (const agent of report.agents) draw(agent, 0)
  if (!byWorktree) {
    lines.push(`Worktrees: ${report.worktrees.length} (use --by worktree for inventory)`)
  }
  lines.push('Attention')
  lines.push(...(report.attention.length ? report.attention.map(safe) : ['none']))
  lines.push(`Unchecked-out branches: ${report.branches.length}`)
  if (byWorktree) lines.push(...report.branches.map(safe))
  width = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1
  return lines.flatMap(line => wrapTextWithAnsi(line || ' ', width)).join('\n')
}
