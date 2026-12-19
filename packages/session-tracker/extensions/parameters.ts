import { type TSchema, Type } from 'typebox'
import { completedReview, patchSchema, threadSchema } from '../schema.js'

const id = Type.String({
  pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$',
  description: 'Stable ID; preserve leading zeros',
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
  raisedDuring: id,
  status: Type.Union(threadSchema.shape.status.options.map(value => Type.Literal(value))),
}
const patchFields = {
  ...common,
  thread: id,
  reviewMode: Type.Union(
    patchSchema.shape.reviewMode.unwrap().options.map(value => Type.Literal(value)),
  ),
  needsHuman: Type.Boolean({
    description: 'Waiting requires human action; cleared when leaving waiting',
  }),
  standalone: Type.Boolean(),
  companions: Type.Array(id),
  status: Type.Union(patchSchema.shape.status.options.map(value => Type.Literal(value))),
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
  id,
  title: text,
  status: threadFields.status,
  ...Type.Partial(Type.Omit(Type.Object(threadFields), ['title', 'status'])).properties,
}, objectOptions)
const patchCreate = Type.Object({
  id,
  title: text,
  thread: id,
  status: patchFields.status,
  ...Type.Partial(Type.Omit(Type.Object(patchFields), ['title', 'thread', 'status'])).properties,
}, objectOptions)
const threadUpdate = Type.Object(updateFields(threadFields, ['title', 'status']), {
  ...objectOptions,
  minProperties: 1,
})
const patchUpdate = Type.Object(updateFields(patchFields, ['title', 'status', 'thread']), {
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
    tuicrPath: text,
  }, objectOptions),
])
const reviewComplete = Type.Object({
  handoffId: text,
  revision: text,
  tuicrPath: text,
  outcome: Type.Union(
    completedReview.shape.outcome.options.map(value => Type.Literal(value)),
  ),
  next: text,
}, objectOptions)
export const parameters = {
  status: Type.Object({
    view: Type.Optional(
      Type.Union(
        ['show', 'full', 'batch', 'actionable', 'attention'].map(value => Type.Literal(value)),
      ),
    ),
  }, objectOptions),
  init: Type.Object(metadata, objectOptions),
  thread: records(threadCreate, threadUpdate),
  patch: records(patchCreate, patchUpdate),
  focus: Type.Union([
    Type.Object({ action: Type.Literal('set'), id, ...metadata }, objectOptions),
    Type.Object({ action: Type.Literal('return'), ...metadata }, objectOptions),
  ]),
  batch: Type.Object({
    action: Type.Union([Type.Literal('authorize'), Type.Literal('remove')]),
    id,
    ...metadata,
  }, objectOptions),
  review: Type.Union([
    Type.Object({ action: Type.Literal('set'), id, data: reviewSet, ...metadata }, objectOptions),
    Type.Object(
      { action: Type.Literal('complete'), id, data: reviewComplete, ...metadata },
      objectOptions,
    ),
  ]),
}
