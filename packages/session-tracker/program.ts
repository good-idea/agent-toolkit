import { Command, CommanderError, Option } from 'commander'
import { join } from 'node:path'
import { applyCommand, type MutationCommand } from './commands.js'
import { jsonHelp } from './help.js'
import type { Snapshot } from './model.js'
import { statusMarkdown, statusReport, type StatusView } from './report.js'
import { resolveSession } from './session.js'
import { createSessionStore } from './store.js'

export type TrackerCommand =
  | MutationCommand
  | { type: 'init'; reason?: string; reference?: string }
  | { type: 'show' }
  | { type: 'clear'; confirmation?: string }
  | {
    type: 'status'
    view: StatusView
    json: boolean
  }
export type SessionIdentity = { root: string; sessionId: string }
export type CommandHandler = (
  command: TrackerCommand,
  session: SessionIdentity,
) => Promise<string> | string
export type ProgramResult = { stdout: string; stderr: string; exitCode: number }

/* Parse CLI data as an object; domain validation belongs to applyCommand. */
function jsonObject(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Expected a JSON object')
  }
  return parsed as Record<string, unknown>
}

/* Connect the adapter to storage and apply each mutation under the store lock. */
export async function realHandler(
  command: TrackerCommand,
  session: SessionIdentity,
): Promise<string> {
  if (command.type === 'clear') {
    const path = join(session.root, session.sessionId)
    if (command.confirmation === undefined) {
      return `Session ID: ${session.sessionId}\nPath: ${path}\nClear irreversibly deletes this session's tracker, including its snapshot, history and notes. External references and other sessions are not deleted.\nTo delete, run clear --confirm ${session.sessionId}\n`
    }
    if (command.confirmation !== session.sessionId) {
      throw new Error('Confirmation must match the current session ID exactly')
    }
    await createSessionStore(session.root, session.sessionId).clear(command.confirmation)
    return `Cleared tracker for session ${session.sessionId}\n`
  }
  const store = createSessionStore(session.root, session.sessionId)
  if (command.type === 'show') return `${JSON.stringify((await store.read()).snapshot, null, 2)}\n`
  if (command.type === 'status') {
    const report = statusReport((await store.read()).snapshot, command.view)
    return command.json ? `${JSON.stringify(report, null, 2)}\n` : statusMarkdown(report)
  }
  if (command.type === 'init') {
    const empty: Snapshot = { version: 1, focus: null, returnTo: [], threads: [], patches: [] }
    const { reason, reference } = command
    const state = await store.init(empty, {
      type: 'init',
      ...(reason !== undefined ? { reason } : {}),
      ...(reference !== undefined ? { reference } : {}),
    })
    return `${JSON.stringify(state.snapshot, null, 2)}\n`
  }
  const state = await store.update(snapshot => applyCommand(snapshot, command))
  return `${JSON.stringify(state.snapshot, null, 2)}\n`
}

/* Build an isolated Commander instance, including its routing and output sinks. */
function createProgram(
  env: NodeJS.ProcessEnv,
  handler: CommandHandler,
  output: { stdout: string; stderr: string },
): Command {
  const program = new Command()
    .name('session-tracker')
    .description('Session tracker (current PI_SESSION_ID only)')
    .configureOutput({
      writeOut: text => {
        output.stdout += text
      },
      writeErr: text => {
        output.stderr += text
      },
    })
    .exitOverride()
    .allowExcessArguments(false)
  const seen = new Set<string>()
  const valueOption = (flag: string, description: string, placeholder = 'text') =>
    new Option(`--${flag} <${placeholder}>`, description).argParser(value => {
      if (!value.trim() || value.startsWith('--')) throw new Error(`Invalid --${flag}`)
      return value
    })
  program.addOption(valueOption('reason', 'Record a reason in event history'))
    .addOption(valueOption('reference', 'Record an evidence reference in event history'))
    .addOption(valueOption('view', 'Status view: full, batch, actionable, or attention'))
    .option('--json', 'Output status as JSON')
  for (const name of ['reason', 'reference', 'view', 'json']) {
    program.on(`option:${name}`, () => {
      if (seen.has(name)) throw new Error(`Invalid --${name}`)
      seen.add(name)
    })
  }
  program.addHelpText(
    'after',
    `
Status views: full shows all patches; batch shows authorized patches; actionable shows
    authorized ready or needs-review patches, or agent-reviewed patches requiring remediation
    after changes were requested, without an active handoff and with prerequisites complete.
    Attention shows human-review or needs-feedback patches, open handoffs, and blocked
    handoffs only when humanAction is present. Review mode alone does not indicate waiting.
Examples:
    session-tracker thread-create '{"id":"01","title":"Work","status":"active"}' --reason 'Start work'
    session-tracker status --view actionable --json
    session-tracker review-set 01 '{"state":"blocked","worktree":"/repo","branch":"feature","checks":"pending","next":"Ask permission","reason":"Index locked","humanAction":"Allow staging"}'
    session-tracker review-set 01 '{"state":"open","worktree":"/repo","branch":"feature","revision":"<full-sha>","window":"session:1 review-name","tuicrPath":"/absolute/review.json","checks":"tests passed","next":"Await feedback"}'
    session-tracker review-complete 01 '{"handoffId":"<handoff-id>","revision":"<full-sha>","tuicrPath":"/absolute/review.json","outcome":"approved","next":"Await integration decision"}'
Each open generates a handoffId; recover it with show and use the ID for that review.
Revisions require a full lowercase SHA or full base..tip, not refs or abbreviations.
JSON fields and relationships follow the snapshot model. IDs are strings, including leading zeros.
Data lives under $PI_CODING_AGENT_DIR/session-tracker, or ~/.pi/agent/session-tracker.
PI_CODING_AGENT_DIR, when set, must be absolute. Reasons and references are recorded in history.
`,
  )
  /* Build a command only after Commander has validated the full option set. */
  async function dispatch(
    type: TrackerCommand['type'],
    params: string[],
    confirmation?: string,
  ): Promise<void> {
    const options = program.opts<
      { reason?: string; reference?: string; view?: string; json?: boolean }
    >()
    if (
      (type === 'show' || type === 'status' || type === 'clear')
      && (options.reason !== undefined || options.reference !== undefined)
    ) throw new Error(`${type} does not accept event metadata`)
    if (type !== 'status' && (options.view !== undefined || options.json)) {
      throw new Error('Status options require status')
    }
    let command: TrackerCommand
    if (type === 'show') command = { type }
    else if (type === 'clear') {
      command = { type, ...(confirmation !== undefined ? { confirmation } : {}) }
    } else if (type === 'status') {
      const view = options.view ?? 'full'
      if (!['full', 'batch', 'actionable', 'attention'].includes(view)) {
        throw new Error('Invalid --view')
      }
      command = { type, view: view as StatusView, json: options.json ?? false }
    } else {
      const metadata = {
        ...(options.reason !== undefined ? { reason: options.reason } : {}),
        ...(options.reference !== undefined ? { reference: options.reference } : {}),
      }
      if (type === 'init') command = { type, ...metadata }
      else if (type === 'thread-create' || type === 'patch-create') {
        const data = jsonObject(params[0]!)
        command = {
          type,
          ...(typeof data.id === 'string' ? { id: data.id } : {}),
          data,
          ...metadata,
        }
      } else if (
        type === 'thread-update' || type === 'patch-update' || type === 'review-set'
        || type === 'review-complete'
      ) {
        command = { type, id: params[0]!, data: jsonObject(params[1]!), ...metadata }
      } else command = { type, ...(params[0] !== undefined ? { id: params[0] } : {}), ...metadata }
    }
    output.stdout += await handler(command, await resolveSession(env))
  }
  const definitions: [TrackerCommand['type'], string, string][] = [
    ['init', '', 'Initialize an empty session'],
    ['show', '', 'Print the snapshot as JSON'],
    ['clear', '', 'Preview or irreversibly delete the current session tracker'],
    ['status', '', 'Report recorded state'],
    ['thread-create', '<json>', 'Create a thread'],
    ['thread-update', '<id> <json>', 'Update thread fields'],
    ['patch-create', '<json>', 'Create a patch'],
    ['patch-update', '<id> <json>', 'Update patch fields'],
    ['review-set', '<id> <json>', 'Record blocked preparation or an open review'],
    ['review-complete', '<id> <json>', 'Record outcome for an exact handoff'],
    ['focus', '<id>', 'Switch focus'],
    ['return', '', 'Return to the most recent focus'],
    ['batch-authorize', '<id>', 'Authorize a patch'],
    ['batch-clear', '<id>', 'Remove a patch from the authorized batch'],
  ]
  for (const [type, args, description] of definitions) {
    const subcommand = program.command(`${type} ${args}`.trim()).description(description)
      .allowExcessArguments(false).addHelpText('after', jsonHelp(type))
    if (type === 'clear') {
      let confirmed = false
      subcommand.addOption(
        valueOption(
          'confirm',
          'Delete only when this exactly matches the current session ID',
          'session-id',
        ),
      )
      subcommand.on('option:confirm', () => {
        if (confirmed) throw new Error('Invalid duplicate --confirm')
        confirmed = true
      })
      subcommand.addHelpText(
        'after',
        '\nWithout --confirm, preview the session ID, path and irreversible deletion scope.\nClear requires valid flat private storage; inspect unexpected subdirectories or symlinks manually.\n',
      )
    }
    subcommand.action(async (...values: unknown[]) => {
      await dispatch(
        type,
        values.slice(0, args ? args.split(' ').length : 0) as string[],
        subcommand.opts<{ confirm?: string }>().confirm,
      )
    })
  }
  return program
}

/* Run one isolated invocation without process exit or writes to process streams. */
export async function runProgram(
  argv: string[],
  env: NodeJS.ProcessEnv,
  handler: CommandHandler = realHandler,
): Promise<ProgramResult> {
  const output = { stdout: '', stderr: '' }
  const program = createProgram(env, handler, output)
  try {
    await program.parseAsync(argv, { from: 'user' })
    return { ...output, exitCode: 0 }
  } catch (error) {
    if (error instanceof CommanderError) return { ...output, exitCode: error.exitCode }
    return {
      ...output,
      stderr: `${output.stderr}${error instanceof Error ? error.message : String(error)}\n`,
      exitCode: 1,
    }
  }
}
