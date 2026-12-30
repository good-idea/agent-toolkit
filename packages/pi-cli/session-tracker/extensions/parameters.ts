import { completedReview, threadSchema, workItemSchema } from '@good-idea/session-tracker'
import { type TSchema, Type } from 'typebox'

const id = Type.String({
  pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$',
  description:
    'Stable thread or WorkItem ID; prefer short numeric IDs with an optional short prefix; preserve leading zeros',
})
const text = Type.String({ minLength: 1 })
const list = Type.Array(text)
const metadata = { reason: Type.Optional(text), reference: Type.Optional(text) }
const common = {
  title: text,
  parent: id,
  dependsOn: Type.Array(id),
  source: text,
  statusNote: Type.String({ minLength: 1, maxLength: 240, description: 'Single line' }),
  next: text,
  references: list,
}
const threadFields = {
  ...common,
  status: Type.Union(threadSchema.shape.status.options.map(value => Type.Literal(value))),
}
const workItemFields = {
  ...common,
  thread: id,
  worker: Type.Object({
    delegationId: Type.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$' }),
    sessionId: Type.String({
      pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
      description: 'Full Pi session ID',
    }),
  }, { additionalProperties: false }),
  reviewMode: Type.Union(
    workItemSchema.shape.reviewMode.unwrap().options.map(value => Type.Literal(value)),
  ),
  needsHuman: Type.Boolean({
    description: 'Waiting requires human action; cleared when leaving waiting',
  }),
  standalone: Type.Boolean(),
  companions: Type.Array(id),
  status: Type.Union(workItemSchema.shape.status.options.map(value => Type.Literal(value))),
}

/* Updates may remove optional fields with null; required fields cannot be removed. */
function updateFields<T extends Record<string, TSchema>>(fields: T, required: string[]) {
  return Object.fromEntries(
    Object.entries(fields).map((
      [key, schema],
    ) => [key, Type.Optional(required.includes(key) ? schema : Type.Union([schema, Type.Null()]))]),
  )
}
const objectOptions = { additionalProperties: false }
const threadCreate = Type.Object({
  ...Type.Partial(Type.Object(threadFields)).properties,
  id: Type.Optional(id),
  title: text,
  parent: Type.Union([id, Type.Null()], {
    description: 'Conceptual parent thread ID, or null for a root',
  }),
}, objectOptions)
const workItemCreate = Type.Object({
  id,
  title: text,
  thread: id,
  status: workItemFields.status,
  ...Type.Partial(Type.Omit(Type.Object(workItemFields), ['title', 'thread', 'status'])).properties,
}, objectOptions)
const threadUpdate = Type.Object(updateFields(threadFields, ['title', 'status']), {
  ...objectOptions,
  minProperties: 1,
})
const workItemUpdate = Type.Object(updateFields(workItemFields, ['title', 'status', 'thread']), {
  ...objectOptions,
  minProperties: 1,
})
function records<C extends TSchema, U extends TSchema>(create: C, update: U) {
  return Type.Union([
    Type.Object({ action: Type.Literal('create'), data: create, ...metadata }, objectOptions),
    Type.Object({ action: Type.Literal('update'), id, data: update, ...metadata }, objectOptions),
  ])
}
const reviewCommon = { worktree: text, branch: text, checks: text, next: text }
const lumiere = Type.Object({
  target: Type.String({
    pattern: '^commit:([0-9a-f]{40}|[0-9a-f]{64})$',
    description: 'Must match the tip of the full base..tip revision',
  }),
  windowId: Type.String({ pattern: '^@[0-9]+$', description: 'Verified tmux window ID' }),
  paneId: Type.String({ pattern: '^%[0-9]+$', description: 'Verified tmux pane ID' }),
}, objectOptions)
const reviewSet = Type.Union([
  Type.Object({
    state: Type.Literal('blocked'),
    ...reviewCommon,
    reason: text,
    revision: Type.Optional(text),
    window: Type.Optional(text),
    humanAction: Type.Optional(text),
  }, objectOptions),
  Type.Object({
    state: Type.Literal('open'),
    ...reviewCommon,
    revision: text,
    window: text,
    lumiere,
  }, objectOptions),
])
const completionCommon = {
  handoffId: text,
  revision: text,
  outcome: Type.Union(
    completedReview.shape.outcome.options.map(value => Type.Literal(value)),
  ),
  next: text,
}
const reviewComplete = Type.Object({ ...completionCommon, lumiere }, objectOptions)
export const parameters = {
  guidance: Type.Union([
    Type.Object({ action: Type.Literal('list') }, objectOptions),
    Type.Object({
      action: Type.Literal('add'),
      data: Type.Object({
        text: Type.String({ minLength: 1, maxLength: 240 }),
        scope: Type.String({ minLength: 1, maxLength: 240 }),
        references: Type.Optional(list),
        source: Type.Optional(text),
      }, objectOptions),
      ...metadata,
    }, objectOptions),
    Type.Object({
      action: Type.Literal('update'),
      id,
      data: Type.Object(
        {
          ...updateFields({
            text: Type.String({ minLength: 1, maxLength: 240 }),
            scope: Type.String({ minLength: 1, maxLength: 240 }),
            references: list,
            source: text,
          }, ['text', 'scope']),
          clear: Type.Optional(
            Type.Array(Type.Union([Type.Literal('source'), Type.Literal('references')]), {
              minItems: 1,
              uniqueItems: true,
            }),
          ),
        },
        { ...objectOptions, minProperties: 1 },
      ),
      ...metadata,
    }, objectOptions),
    ...['review', 'supersede', 'dismiss'].map(action =>
      Type.Object({ action: Type.Literal(action), id, ...metadata }, objectOptions)
    ),
  ]),
  status: Type.Object({
    view: Type.Optional(
      Type.Union(
        ['brief', 'show', 'full', 'actionable', 'attention'].map(value => Type.Literal(value)),
      ),
    ),
  }, objectOptions),
  init: Type.Object(metadata, objectOptions),
  thread: records(threadCreate, threadUpdate),
  workItem: records(workItemCreate, workItemUpdate),
  focus: Type.Union([
    Type.Object({ action: Type.Literal('set'), id, ...metadata }, objectOptions),
    Type.Object({ action: Type.Literal('return'), ...metadata }, objectOptions),
  ]),
  review: Type.Union([
    Type.Object({ action: Type.Literal('set'), id, data: reviewSet, ...metadata }, objectOptions),
    Type.Object(
      { action: Type.Literal('complete'), id, data: reviewComplete, ...metadata },
      objectOptions,
    ),
  ]),
}
