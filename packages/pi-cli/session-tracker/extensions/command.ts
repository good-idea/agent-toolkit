import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import {
  completedIds,
  createSessionStore,
  executeTracker,
  realHandler,
  resolveSession,
  runProgram,
  statusDisplay,
} from '@good-idea/session-tracker'
import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { refreshFooter, trackerEnv } from './context.js'
import { renderGuidance } from './guidance.js'
import { showTrackerModal } from './modal.js'
import { moveTracker } from './move.js'
import { openReview, openWorker } from './navigation.js'
import { renderStatusTable, renderTrackerGuide } from './status-table.js'
import { renderWorkspace, workspaceSource } from './workspace-ui.js'
import { joinGroup, recordIntent, workspaceOverview } from './workspace.js'

/* Split quoted arguments without invoking a shell or expanding substitutions. */
function parseArguments(input: string): string[] {
  const args: string[] = []
  let value = ''
  let started = false
  let quote: "'" | '"' | undefined
  for (let index = 0; index < input.length; index++) {
    const char = input[index]!
    if (char === '\\' && quote !== "'") {
      const next = input[++index]
      if (next === undefined) throw new Error('Trailing escape in arguments')
      if (quote === '"' && next !== '"' && next !== '\\') value += '\\'
      value += next
      started = true
    } else if (quote && char === quote) {
      quote = undefined
    } else if (!quote && (char === "'" || char === '"')) {
      quote = char
      started = true
    } else if (!quote && /\s/.test(char)) {
      if (started) args.push(value)
      value = ''
      started = false
    } else {
      value += char
      started = true
    }
  }
  if (quote) throw new Error('Unterminated quote in arguments')
  if (started) args.push(value)
  return args
}

/* Deletion is available only through an explicit interactive confirmation. */
async function clearTracker(ctx: ExtensionCommandContext): Promise<void> {
  if (!ctx.hasUI) throw new Error('Clearing a tracker requires interactive confirmation')
  const cwd = ctx.cwd
  const session = await resolveSession(trackerEnv(ctx))
  const path = join(session.root, session.sessionId)
  const directory = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  )
  try {
    const identity = await directory.stat({ bigint: true })
    const choice = await ctx.ui.select(
      `Clear session tracker?\nSession ID: ${session.sessionId}\nPath: ${path}\nThis irreversibly deletes this session's tracker, including its snapshot, history and notes. Other sessions and external references are not deleted.`,
      ['Cancel', 'Delete tracker'],
    )
    if (choice !== 'Delete tracker') {
      ctx.ui.notify('Tracker clear cancelled', 'info')
      return
    }
    const current = await resolveSession(trackerEnv(ctx))
    if (
      ctx.cwd !== cwd || current.root !== session.root || current.sessionId !== session.sessionId
    ) {
      throw new Error('Session or directory changed during confirmation; nothing deleted')
    }
    await createSessionStore(session.root, session.sessionId).clear(session.sessionId, {
      dev: identity.dev,
      ino: identity.ino,
    })
    ctx.ui.notify(`Cleared tracker for session ${session.sessionId}`, 'info')
    await refreshFooter(ctx)
  } finally {
    await directory.close()
  }
}

/* Only consume the slash-specific flag on an explicit status command. */
function statusArguments(argv: string[]): { argv: string[]; full: boolean } {
  if (argv[0] !== 'status') return { argv, full: false }
  const result = [argv[0]]
  let full = false
  for (let index = 1; index < argv.length; index++) {
    const arg = argv[index]!
    if (arg === '--') {
      result.push(...argv.slice(index))
      break
    }
    if (['--view', '--reason', '--reference'].includes(arg)) {
      result.push(arg)
      if (index + 1 < argv.length) result.push(argv[++index]!)
    } else if (arg === '--full') {
      if (full) throw new Error('Invalid --full')
      full = true
    } else result.push(arg)
  }
  return { argv: result, full }
}

/* Keep CLI output in the UI, outside the model conversation. */
export default function registerTrackerCommand(
  pi: ExtensionAPI,
  nudge: (ctx: ExtensionCommandContext, args: string[]) => void,
): void {
  pi.registerCommand('tracker', {
    description:
      'Session tracker: /tracker guide for field guide (/tracker ? alias); /tracker --help for CLI help',
    handler: async (input, ctx) => {
      try {
        const argv = parseArguments(input)
        if (argv[0] === 'nudge') return nudge(ctx, argv.slice(1))
        if (argv[0] === 'move') {
          await moveTracker(ctx, argv.slice(1))
          return
        }
        if (argv[0] === 'workspace') {
          const source = workspaceSource(ctx)
          const args = argv.slice(1)
          if (args[0] === 'join') {
            if (args.length < 2 || args.length > 3 || !args[1]) {
              throw new Error('Usage: /tracker workspace join NAME [responsibility]')
            }
            await joinGroup(source, args[1]!, args[2])
            ctx.ui.notify('Workspace group joined', 'info')
            return
          }
          if (args[0] === 'leave') {
            if (args.length !== 1) throw new Error('Usage: /tracker workspace leave')
            await joinGroup(source, '')
            ctx.ui.notify('Workspace group left', 'info')
            return
          }
          if (args[0] === 'target') {
            if (args.length !== 3 || !args[1] || !args[2]) {
              throw new Error('Usage: /tracker workspace target DELEGATION BRANCH')
            }
            await recordIntent(source, args[1], args[2])
            ctx.ui.notify('Workspace target recorded', 'info')
            return
          }
          let byWorktree = false
          let all = false
          let self = false
          let group: string | undefined
          for (let i = 0; i < args.length; i++) {
            if (args[i] === '--by' && args[++i] === 'worktree' && !byWorktree) byWorktree = true
            else if (args[i] === '--all' && !all) all = true
            else if (args[i] === '--self' && !self) self = true
            else if (
              args[i] === '--group' && group === undefined && args[i + 1]
              && !args[i + 1]!.startsWith('--')
            ) group = args[++i]
            else {throw new Error(
                'Usage: /tracker workspace [--by worktree] [--group NAME] [--self] [--all]',
              )}
          }
          let report = await workspaceOverview(source, { group, self, all: all || byWorktree })
          const render = (width: number) =>
            renderWorkspace(report, width, byWorktree)
            + (report.hiddenFinished
              ? `\n${report.hiddenFinished} finished workers hidden; use --all for history.`
              : '')
          if (ctx.hasUI && ctx.mode === 'tui') {
            await showTrackerModal(ctx, width => render(width), async () => {
              report = await workspaceOverview(source, { group, self, all: all || byWorktree })
            })
          } else ctx.ui.notify(render(Math.max(1, (process.stdout.columns ?? 80) - 2)), 'info')
          return
        }
        if (argv[0] === 'guidance') {
          const args = argv.slice(1)
          const session = await resolveSession(trackerEnv(ctx))
          if (args[0] === 'add') {
            if (args.length < 2) throw new Error('Usage: /tracker guidance add <text>')
            const result = await executeTracker({
              type: 'guidance-add',
              data: { text: args.slice(1).join(' '), scope: 'session' },
            }, session)
            ctx.ui.notify(`Added guidance ${result.guidance!.at(-1)!.id}; awaiting review.`, 'info')
            return
          }
          if (args[0] === 'review' && args.length === 2) {
            await executeTracker({ type: 'guidance-review', id: args[1] }, session)
            ctx.ui.notify(`Reviewed guidance ${args[1]}; it remains active.`, 'info')
            return
          }
          if (args.length > 1 || (args.length === 1 && args[0] !== 'review')) {
            throw new Error('Usage: /tracker guidance [add <text>|review [id]]')
          }
          const snapshot = await executeTracker({ type: 'show' }, session)
          const mode = args[0] === 'review' ? 'pending' : 'active'
          if (ctx.mode === 'tui') {
            await showTrackerModal(ctx, width => renderGuidance(snapshot, width, mode))
          } else {ctx.ui.notify(
              renderGuidance(snapshot, Math.max(1, (process.stdout.columns ?? 80) - 2), mode),
              'info',
            )}
          return
        }
        if (argv[0] === 'open') {
          if (!ctx.hasUI || ctx.mode !== 'tui') {
            throw new Error('Tracker navigation requires an interactive Pi TUI')
          }
          if (
            argv.length < 2 || argv.length > 3 || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(argv[1]!)
            || (argv.length === 3 && !['worker', 'review'].includes(argv[2]!))
          ) {
            throw new Error('Usage: /tracker open <work-item-id> [worker|review]')
          }
          const session = await resolveSession(trackerEnv(ctx))
          const snapshot = await executeTracker({ type: 'show' }, session)
          const workItem = snapshot.workItems.find(item => item.id === argv[1])
          if (!workItem) throw new Error('WorkItem not found; check /tracker full')
          const worker = workItem.worker
          const review = workItem.review?.state === 'open'
            ? workItem.review
            : undefined
          let target: string | undefined = argv[2]
          if (!target && worker && review) {
            target = await ctx.ui.select(`Open WorkItem ${workItem.id}`, ['worker', 'review'])
            if (target === undefined) return
            if (target !== 'worker' && target !== 'review') {
              throw new Error('Invalid navigation selection')
            }
            const current = await resolveSession(trackerEnv(ctx))
            const fresh = await executeTracker({ type: 'show' }, current)
            if (
              current.root !== session.root || current.sessionId !== session.sessionId
              || JSON.stringify(fresh.workItems.find(item => item.id === workItem.id))
                !== JSON.stringify(workItem)
            ) {
              throw new Error('WorkItem or session changed; retry navigation')
            }
          }
          target ??= worker ? 'worker' : review ? 'review' : undefined
          if (target === 'worker' && worker) openWorker(pi, ctx, worker.delegationId)
          else if (target === 'review' && review) await openReview(review)
          else {throw new Error(
              `No ${
                target ?? 'worker or open Lumiere review'
              } recorded for this WorkItem; inspect /tracker show`,
            )}
          return
        }
        if (argv[0] === 'guide' || argv[0] === '?') {
          if (argv.length !== 1) throw new Error('The tracker guide takes no arguments')
          if (ctx.mode === 'tui') await showTrackerModal(ctx, renderTrackerGuide)
          else {ctx.ui.notify(
              renderTrackerGuide(Math.max(1, (process.stdout.columns ?? 80) - 2)),
              'info',
            )}
          return
        }
        if (
          (argv.length === 0 || (argv.length === 1 && (argv[0] === 'full' || argv[0] === 'status')))
          && ctx.mode === 'tui'
        ) {
          const snapshot = await executeTracker(
            { type: 'show' },
            await resolveSession(trackerEnv(ctx)),
          )
          const { report, colors } = statusDisplay(snapshot, 'full')
          const records = [...snapshot.threads, ...snapshot.workItems]
          const complete = completedIds(snapshot)
          const blockers = new Map(
            records.map(record => [
              record.id,
              (record.dependsOn ?? []).filter(id => !complete.has(id)),
            ]),
          )
          await refreshFooter(ctx)
          await showTrackerModal(
            ctx,
            (width, theme) =>
              [
                renderGuidance(snapshot, width, 'compact'),
                renderStatusTable(report, width, theme, false, colors, {
                  hideDone: argv[0] !== 'full',
                  blockers,
                }),
              ].filter(Boolean).join('\n\n'),
          )
          return
        }
        if (input.trim() === 'clear') {
          await clearTracker(ctx)
          return
        }
        const status = statusArguments(
          argv.length === 1 && argv[0] === 'full' ? ['status'] : argv.length ? argv : ['status'],
        )
        const result = await runProgram(status.argv, trackerEnv(ctx), async (command, session) => {
          if (command.type !== 'status' || command.json || ctx.mode !== 'tui') {
            return realHandler(command, session)
          }
          const snapshot = await executeTracker({ type: 'show' }, session)
          const { report, colors } = statusDisplay(snapshot, command.view)
          const width = Math.max(1, (process.stdout.columns ?? 80) - 2)
          return renderStatusTable(report, width, ctx.ui.theme, status.full, colors)
        })
        if (result.stdout) {
          const help = (argv[0] === 'status' || argv[0] === '--help') && argv.includes('--help')
            ? '\n/tracker status --full shows all display fields; /tracker guide shows the field guide (slash only; /tracker ? is an alias).\n/tracker guidance [add <text>|review [id]] views or manages session guidance.\n/tracker nudge on|off|status controls idle reminders for this session.'
            : ''
          ctx.ui.notify(result.stdout.trimEnd() + help, 'info')
        }
        if (result.stderr) ctx.ui.notify(result.stderr.trimEnd(), 'error')
        if (result.exitCode === 0) await refreshFooter(ctx)
      } catch (error) {
        ctx.ui.notify(error instanceof Error ? error.message : String(error), 'error')
      }
    },
  })
}
