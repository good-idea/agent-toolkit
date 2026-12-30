import { Command, CommanderError, Option } from 'commander'
import { join } from 'node:path'
import { executeTracker, type SessionIdentity } from './app.js'
import type { MutationCommand } from './commands.js'
import { jsonHelp } from './help.js'
import { statusMarkdown, type StatusView } from './report.js'
import { resolveSession } from './session.js'

export type TrackerCommand =
  | MutationCommand
  | { type: 'init'; reason?: string; reference?: string }
  | { type: 'show' }
  | { type: 'guidance-list' }
  | { type: 'clear' }
  | {
    type: 'status'
    view: StatusView
    json: boolean
  }
export type { SessionIdentity } from './app.js'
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

/* Format the shared operation result for the CLI, keeping clear preview-only. */
export async function realHandler(
  command: TrackerCommand,
  session: SessionIdentity,
): Promise<string> {
  if (command.type === 'clear') {
    const path = join(session.root, session.sessionId)
    return `Session ID: ${session.sessionId}\nPath: ${path}\nClearing irreversibly deletes this session's tracker, including its snapshot, history and notes. External references and other sessions are not deleted.\nPreview only; no data was deleted.\n`
  }
  if (command.type === 'guidance-list') {
    const result = await executeTracker({ type: 'show' }, session)
    return `${JSON.stringify(result.guidance ?? [], null, 2)}\n`
  }
  if (command.type === 'status') {
    const report = await executeTracker({ type: 'status', view: command.view }, session)
    return command.json
      ? `${JSON.stringify(report, null, 2)}\n`
      : statusMarkdown(report)
  }
  const result = await executeTracker(command, session)
  return `${JSON.stringify(result, null, 2)}\n`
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
    .addOption(valueOption('view', 'Status view: full, actionable, or attention'))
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
Status views: full shows all WorkItems; actionable shows ready WorkItems in non-parked
    threads with completed prerequisites and no open or blocked handoff.
    Attention shows waiting WorkItems with needsHuman true, open handoffs, and blocked
    handoffs only when humanAction is present. Review mode alone is not a handoff or approval.
Examples:
    session-tracker thread-create '{"id":"01","title":"Work","parent":null,"status":"active"}' --reason 'Start work'
    session-tracker status --view actionable --json
    session-tracker review-set 01 '{"state":"blocked","worktree":"/repo","branch":"feature","checks":"pending","next":"Ask permission","reason":"Index locked","humanAction":"Allow staging"}'
    session-tracker work-item-update 01 '{"worker":{"delegationId":"worker-1","sessionId":"<full-pi-session-uuid>"}}'
    session-tracker review-set 01 '{"state":"open","worktree":"/repo","branch":"feature","revision":"<full-base>..<full-tip>","window":"review","lumiere":{"target":"commit:<full-tip>","windowId":"@1","paneId":"%2"},"checks":"tests passed","next":"Await feedback"}'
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
  ): Promise<void> {
    const options = program.opts<
      { reason?: string; reference?: string; view?: string; json?: boolean }
    >()
    if (
      (type === 'show' || type === 'status' || type === 'clear' || type === 'guidance-list')
      && (options.reason !== undefined || options.reference !== undefined)
    ) throw new Error(`${type} does not accept event metadata`)
    if (type !== 'status' && (options.view !== undefined || options.json)) {
      throw new Error('Status options require status')
    }
    let command: TrackerCommand
    if (type === 'show' || type === 'guidance-list') command = { type }
    else if (type === 'clear') command = { type }
    else if (type === 'status') {
      const view = options.view ?? 'full'
      if (!['full', 'actionable', 'attention'].includes(view)) {
        throw new Error('Invalid --view')
      }
      command = { type, view: view as StatusView, json: options.json ?? false }
    } else {
      const metadata = {
        ...(options.reason !== undefined ? { reason: options.reason } : {}),
        ...(options.reference !== undefined ? { reference: options.reference } : {}),
      }
      if (type === 'init') command = { type, ...metadata }
      else if (type === 'thread-create' || type === 'work-item-create' || type === 'guidance-add') {
        const data = jsonObject(params[0]!)
        command = {
          type,
          ...(typeof data.id === 'string' ? { id: data.id } : {}),
          data,
          ...metadata,
        }
      } else if (
        type === 'thread-update' || type === 'work-item-update' || type === 'review-set'
        || type === 'review-complete' || type === 'guidance-update'
      ) {
        command = { type, id: params[0]!, data: jsonObject(params[1]!), ...metadata }
      } else command = { type, ...(params[0] !== undefined ? { id: params[0] } : {}), ...metadata }
    }
    output.stdout += await handler(command, await resolveSession(env))
  }
  const definitions: [TrackerCommand['type'], string, string][] = [
    ['init', '', 'Initialize an empty session'],
    ['show', '', 'Print the snapshot as JSON'],
    ['clear', '', 'Preview the current session tracker clearing scope (no deletion)'],
    ['status', '', 'Report recorded state'],
    ['guidance-list', '', 'List session guidance'],
    ['guidance-add', '<json>', 'Add guidance (text, scope, optional references and source)'],
    ['guidance-update', '<id> <json>', 'Edit active guidance and resurface meaningful changes'],
    ['guidance-review', '<id>', 'Mark active guidance reviewed without deactivating it'],
    ['guidance-supersede', '<id>', 'Supersede active guidance'],
    ['guidance-dismiss', '<id>', 'Dismiss active guidance'],
    ['thread-create', '<json>', 'Create a thread'],
    ['thread-update', '<id> <json>', 'Update thread fields'],
    ['work-item-create', '<json>', 'Create a WorkItem'],
    ['work-item-update', '<id> <json>', 'Update WorkItem fields'],
    ['review-set', '<id> <json>', 'Record blocked preparation or an open review'],
    ['review-complete', '<id> <json>', 'Record outcome for an exact handoff'],
    ['focus', '<id>', 'Switch focus'],
    ['return', '', 'Return to the most recent focus'],
  ]
  for (const [type, args, description] of definitions) {
    const subcommand = program.command(`${type} ${args}`.trim()).description(description)
      .allowExcessArguments(false).addHelpText('after', jsonHelp(type))
    subcommand.action(async (...values: unknown[]) => {
      await dispatch(
        type,
        values.slice(0, args ? args.split(' ').length : 0) as string[],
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
