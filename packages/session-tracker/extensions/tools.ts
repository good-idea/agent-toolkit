import {
  type ExtensionAPI,
  type ExtensionContext,
  truncateHead,
} from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'
import { z } from 'zod'
import { executeTracker, type TrackerOperation } from '../app.js'
import { patchSchema, threadSchema } from '../schema.js'
import { resolveSession } from '../session.js'
import { refreshFooter, trackerEnv } from './context.js'
import { parameters } from './parameters.js'

const namespace = { name: 'tracker', description: 'Explicit session-local coordination tracker' }
/*
 * Derive the published JSON schemas from the saved model so status and review
 * fields stay discoverable without maintaining another copy of the model.
 */
const threadOutput = Type.Unsafe(z.toJSONSchema(threadSchema))
const patchOutput = Type.Unsafe(z.toJSONSchema(patchSchema.extend({
  batchAuthorized: z.boolean().optional(),
})))
const outputSchema = Type.Object({
  result: Type.Object({
    focus: Type.Union([Type.String(), Type.Null()]),
    returnTo: Type.Array(Type.String()),
    version: Type.Optional(Type.Number()),
    view: Type.Optional(Type.String()),
    threads: Type.Optional(Type.Array(threadOutput)),
    patches: Type.Optional(Type.Array(patchOutput)),
    batch: Type.Optional(Type.Object({ approved: Type.Array(Type.String()) })),
    record: Type.Optional(
      Type.Union([threadOutput, patchOutput], {
        description: 'Affected thread or patch, including review handoff ID when opened',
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
  const id = affectedId ?? dataId
  const output = command.type === 'show' || command.type === 'status' ? result : {
    focus: result.focus,
    returnTo: result.returnTo,
    batch: 'batch' in result ? result.batch : undefined,
    record: [...result.threads, ...result.patches].find(item => item.id === id),
  }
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
  const common = { exposure: 'deferred' as const, namespace, outputSchema }
  pi.registerTool({
    ...common,
    name: 'tracker_status',
    label: 'Tracker status',
    description:
      'Read current session tracker: show snapshot or a full, batch, actionable, or attention report.',
    parameters: parameters.status,
    async execute(_id, args, _signal, _update, ctx) {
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
    ...common,
    name: 'tracker_thread',
    label: 'Tracker thread',
    description: 'Create or update a thread in the current tracker.',
    parameters: parameters.thread,
    async execute(_id, args, _signal, _update, ctx) {
      const { action, ...rest } = args
      return run({ type: action === 'create' ? 'thread-create' : 'thread-update', ...rest }, ctx)
    },
  })
  pi.registerTool({
    ...common,
    name: 'tracker_patch',
    label: 'Tracker patch',
    description:
      'Create or update a patch. Status is not approval; needsHuman marks waiting for a user.',
    parameters: parameters.patch,
    async execute(_id, args, _signal, _update, ctx) {
      const { action, ...rest } = args
      return run({ type: action === 'create' ? 'patch-create' : 'patch-update', ...rest }, ctx)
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
    name: 'tracker_batch',
    label: 'Tracker batch',
    description:
      'Authorize or remove a patch from the current batch; authorization is not readiness.',
    parameters: parameters.batch,
    async execute(_id, args, _signal, _update, ctx) {
      const { action, ...rest } = args
      return run({ type: action === 'authorize' ? 'batch-authorize' : 'batch-clear', ...rest }, ctx)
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
