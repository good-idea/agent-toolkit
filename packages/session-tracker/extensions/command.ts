import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent'
import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { executeTracker } from '../app.js'
import { realHandler, runProgram } from '../program.js'
import { completedIds, statusDisplay } from '../report.js'
import { resolveSession } from '../session.js'
import { createSessionStore } from '../store.js'
import { refreshFooter, trackerEnv } from './context.js'
import { showTrackerModal } from './modal.js'
import { renderStatusTable, renderTrackerGuide } from './status-table.js'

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
export default function registerTrackerCommand(pi: ExtensionAPI): void {
  pi.registerCommand('tracker', {
    description:
      'Session tracker: /tracker guide for field guide (/tracker ? alias); /tracker --help for CLI help',
    handler: async (input, ctx) => {
      try {
        const argv = parseArguments(input)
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
          const records = [...snapshot.threads, ...snapshot.patches]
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
              renderStatusTable(report, width, theme, false, colors, {
                hideDone: argv[0] !== 'full',
                blockers,
              }),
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
            ? '\n/tracker status --full shows all display fields; /tracker guide shows the field guide (slash only; /tracker ? is an alias).'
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
