import {
  type ExtensionAPI,
  type ExtensionContext,
  truncateHead,
} from '@earendil-works/pi-coding-agent'
import {
  executeTracker,
  guidanceSchema,
  resolveSession,
  threadSchema,
  type TrackerOperation,
  workItemSchema,
} from '@good-idea/session-tracker'
import { Type } from 'typebox'
import { z } from 'zod'
import { brief } from './brief.js'
import { refreshFooter, trackerEnv } from './context.js'
import { parameters } from './parameters.js'
import { trackerVersion } from './version.js'
import { workspaceSource } from './workspace-ui.js'
import { briefWorkspace, joinGroup, recordIntent, workspaceOverview } from './workspace.js'

const namespace = { name: 'tracker', description: 'Explicit session-local coordination tracker' }
/*
 * Derive the published JSON schemas from the saved model so status and review
 * fields stay discoverable without maintaining another copy of the model.
 */
const threadOutput = Type.Unsafe(z.toJSONSchema(threadSchema))
const workItemOutput = Type.Unsafe(z.toJSONSchema(workItemSchema))
const outputSchema = Type.Object({
  result: Type.Object({
    focus: Type.Union([Type.String(), Type.Null()]),
    returnTo: Type.Array(Type.String()),
    version: Type.Optional(Type.Number()),
    trackerVersion: Type.Optional(Type.String()),
    summary: Type.Optional(Type.String()),
    guidanceCounts: Type.Optional(
      Type.Object({ active: Type.Number(), unreviewed: Type.Number() }),
    ),
    view: Type.Optional(Type.String()),
    threads: Type.Optional(Type.Array(threadOutput)),
    workItems: Type.Optional(Type.Array(workItemOutput)),
    guidance: Type.Optional(Type.Array(Type.Unsafe(z.toJSONSchema(guidanceSchema)))),
    record: Type.Optional(
      Type.Union([threadOutput, workItemOutput], {
        description: 'Affected thread or WorkItem, including review handoff ID when opened',
      }),
    ),
  }),
})

/* Each operation uses the current Pi session, never a caller-supplied identity. */
async function run(command: TrackerOperation, ctx: ExtensionContext) {
  const result = await executeTracker(command, await resolveSession(trackerEnv(ctx)))
  if (command.type !== 'show' && command.type !== 'status') await refreshFooter(ctx)
  const affectedId = 'id' in command ? command.id : undefined
  const dataId = 'data' in command && typeof command.data?.id === 'string'
    ? command.data.id
    : undefined
  const id = command.type === 'thread-create' ? result.threads.at(-1)?.id : affectedId ?? dataId
  const output = command.type === 'show' || command.type === 'status' ? result : {
    focus: result.focus,
    returnTo: result.returnTo,
    record: [...result.threads, ...result.workItems].find(item => item.id === id),
  }
  return toolResult(output)
}

function toolResult(output: unknown) {
  const text = JSON.stringify(output)
  const truncated = truncateHead(text)
  return {
    content: [{
      type: 'text' as const,
      text: truncated.truncated
        ? `${truncated.content}\n[Truncated; use tracker_status or the CLI to inspect recorded state.]`
        : text,
    }],
    details: undefined,
    structuredContent: { result: JSON.parse(text) },
  }
}

export default function registerTrackerTools(pi: ExtensionAPI) {
  const workspaceOutput = Type.Object({
    result: Type.Object({
      repo: Type.String(),
      agents: Type.Array(Type.Object({
        id: Type.String(),
        name: Type.Optional(Type.String()),
        role: Type.String(),
        group: Type.Optional(Type.String()),
        parent: Type.Optional(Type.String()),
        root: Type.Optional(Type.String()),
        delegationId: Type.Optional(Type.String()),
        activity: Type.String(),
        cwd: Type.Optional(Type.String()),
        branch: Type.Optional(Type.String()),
        target: Type.Optional(Type.String()),
        focus: Type.Optional(Type.String()),
        items: Type.Array(
          Type.Object({ id: Type.String(), title: Type.String(), status: Type.String() }),
        ),
      })),
      worktrees: Type.Optional(Type.Array(
        Type.Object({ path: Type.String(), branch: Type.Optional(Type.String()) }),
      )),
      branches: Type.Optional(Type.Array(Type.String())),
      inventory: Type.Optional(Type.Object({ worktrees: Type.Number(), branches: Type.Number() })),
      attention: Type.Array(Type.String()),
      hiddenFinished: Type.Number(),
      historyHint: Type.Optional(Type.String()),
    }),
  })
  pi.registerTool({
    name: 'tracker_workspace',
    label: 'Tracker workspace',
    namespace,
    exposure: 'deferred',
    description:
      'Read workspace agents, worktrees, branches and attention without changing state. Use brief for inventory counts instead of lists.',
    parameters: Type.Object({
      group: Type.Optional(Type.String()),
      self: Type.Optional(Type.Boolean()),
      all: Type.Optional(Type.Boolean()),
      brief: Type.Optional(Type.Boolean()),
    }),
    outputSchema: workspaceOutput,
    async execute(_id, args, _signal, _update, ctx) {
      const report = await workspaceOverview(workspaceSource(ctx), args)
      const result = args.brief ? briefWorkspace(report) : report
      const text = JSON.stringify(result)
      const truncated = truncateHead(text)
      return {
        content: [{
          type: 'text' as const,
          text: truncated.truncated
            ? `${truncated.content}\n[Truncated; filter by group or self, or use CodeMode to inspect structuredContent.]`
            : text,
        }],
        details: undefined,
        structuredContent: { result: JSON.parse(text) },
      }
    },
  })
  pi.registerTool({
    name: 'tracker_workspace_set',
    label: 'Set tracker workspace',
    namespace,
    exposure: 'deferred',
    description: 'Explicitly join or leave a group, or record a temporary worker target.',
    parameters: Type.Union([
      Type.Object({
        action: Type.Literal('join'),
        group: Type.String({ minLength: 1 }),
        responsibility: Type.Optional(Type.String()),
      }),
      Type.Object({ action: Type.Literal('leave') }),
      Type.Object({
        action: Type.Literal('target'),
        delegationId: Type.String({ minLength: 1 }),
        branch: Type.String({ minLength: 1 }),
      }),
    ]),
    outputSchema: Type.Object({ result: Type.Object({ action: Type.String() }) }),
    async execute(_id, args, _signal, _update, ctx) {
      const source = workspaceSource(ctx)
      if (args.action === 'join') await joinGroup(source, args.group, args.responsibility)
      else if (args.action === 'leave') await joinGroup(source, '')
      else await recordIntent(source, args.delegationId, args.branch)
      const result = { action: args.action }
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        details: undefined,
        structuredContent: { result },
      }
    },
  })
  const common = { exposure: 'deferred' as const, namespace, outputSchema }
  pi.registerTool({
    ...common,
    name: 'tracker_status',
    label: 'Tracker status',
    description:
      'Read current session tracker: brief for bounded focus, gates, next steps and active/unreviewed guidance counts; show for snapshot; full, actionable or attention for reports.',
    parameters: parameters.status,
    async execute(_id, args, _signal, _update, ctx) {
      if (args.view === 'brief') {
        const state = await executeTracker({ type: 'show' }, await resolveSession(trackerEnv(ctx)))
        return toolResult({
          view: 'brief',
          trackerVersion,
          focus: state.focus,
          returnTo: state.returnTo,
          guidanceCounts: {
            active: (state.guidance ?? []).filter(item => item.status === 'active').length,
            unreviewed: (state.guidance ?? []).filter(item =>
              item.status === 'active' && !item.reviewed
            ).length,
          },
          summary: brief(state),
        })
      }
      return run(
        args.view === 'show' ? { type: 'show' } : { type: 'status', view: args.view ?? 'full' },
        ctx,
      )
    },
  })
  pi.registerTool({
    ...common,
    name: 'tracker_init',
    label: 'Tracker init',
    description: 'Explicitly initialize the current session tracker.',
    parameters: parameters.init,
    async execute(_id, args, _signal, _update, ctx) {
      return run({ type: 'init', ...args }, ctx)
    },
  })
  pi.registerTool({
    name: 'tracker_guidance',
    label: 'Tracker guidance',
    namespace,
    exposure: 'deferred',
    description:
      'List or manage session-wide guidance. Review keeps it active; meaningful edits require review again. Use update data.clear to remove source or references.',
    parameters: parameters.guidance,
    outputSchema: Type.Object({ result: Type.Array(Type.Unsafe(z.toJSONSchema(guidanceSchema))) }),
    async execute(_id, args, _signal, _update, ctx) {
      const session = await resolveSession(trackerEnv(ctx))
      if (args.action === 'list') {
        const snapshot = await executeTracker({ type: 'show' }, session)
        return toolResult(snapshot.guidance ?? [])
      }
      const { action, ...rest } = args
      const snapshot = await executeTracker(
        { type: `guidance-${action}`, ...rest } as Exclude<TrackerOperation, { type: 'status' }>,
        session,
      )
      const records = snapshot.guidance ?? []
      const affected = action === 'add'
        ? records.at(-1)
        : records.find(item => 'id' in rest && item.id === rest.id)
      return toolResult(affected ? [affected] : [])
    },
  })
  pi.registerTool({
    ...common,
    name: 'tracker_thread',
    label: 'Tracker thread',
    description:
      'Capture a topic under its conceptual parent, not the current focus. Create with title and parent (null for a root); ID is generated and status defaults to ready. Updates do not switch focus.',
    parameters: parameters.thread,
    async execute(_id, args, _signal, _update, ctx) {
      const { action, ...rest } = args
      return run({ type: action === 'create' ? 'thread-create' : 'thread-update', ...rest }, ctx)
    },
  })
  pi.registerTool({
    ...common,
    name: 'tracker_work_item',
    label: 'Tracker WorkItem',
    description:
      'Create or update a WorkItem. Status is not approval; needsHuman marks waiting for a user.',
    parameters: parameters.workItem,
    async execute(_id, args, _signal, _update, ctx) {
      const { action, ...rest } = args
      return run(
        { type: action === 'create' ? 'work-item-create' : 'work-item-update', ...rest },
        ctx,
      )
    },
  })
  pi.registerTool({
    ...common,
    name: 'tracker_focus',
    label: 'Tracker focus',
    description: 'Set thread focus or return to the previous thread.',
    parameters: parameters.focus,
    async execute(_id, args, _signal, _update, ctx) {
      const { action, ...rest } = args
      return run({ type: action === 'set' ? 'focus' : 'return', ...rest }, ctx)
    },
  })
  pi.registerTool({
    ...common,
    name: 'tracker_review',
    label: 'Tracker review',
    description:
      'Set a blocked or open review, or complete an exact open handoff. Review outcomes update status independently of approval evidence.',
    parameters: parameters.review,
    async execute(_id, args, _signal, _update, ctx) {
      const { action, ...rest } = args
      return run({ type: action === 'set' ? 'review-set' : 'review-complete', ...rest }, ctx)
    },
  })
}
