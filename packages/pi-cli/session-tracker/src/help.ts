import type { z } from 'zod'
import {
  blockedReview,
  completedReview,
  threadCreateSchema,
  threadSchema,
  workItemSchema,
} from './schema.js'

type Shape = Record<string, z.ZodType>

/*
 * Select the fields permitted by the command and classify their saved schema.
 */
function fields(shape: Shape, excluded: string[] = []): { required: string; optional: string } {
  const entries = Object.entries(shape).filter(([key]) => !excluded.includes(key))
  return {
    required: entries.filter(([, schema]) => !schema.isOptional()).map(([key]) => key).join(', '),
    optional: entries.filter(([, schema]) => schema.isOptional()).map(([key]) => key).join(', '),
  }
}

/*
 * Describe create and update payloads using the corresponding record schema.
 */
function recordHelp(kind: 'thread' | 'workItem', create: boolean): string {
  const shape = kind === 'workItem'
    ? workItemSchema.shape
    : create
    ? threadCreateSchema.shape
    : threadSchema.shape
  const excluded = [
    ...(create ? [] : ['id']),
    ...(kind === 'workItem' ? ['review'] : ['raisedDuring']),
  ]
  const selected = fields(shape, excluded)
  const statuses = (kind === 'thread' ? threadSchema.shape.status : workItemSchema.shape.status)
    .options.join(', ')
  const example = kind === 'thread'
    ? create
      ? `thread-create '{"title":"Work","parent":null}'`
      : `thread-update 01 '{"status":"parked","next":"Resume later"}'`
    : create
    ? `work-item-create '{"id":"02","title":"WorkItem","thread":"01","status":"ready"}'`
    : `work-item-update 02 '{"status":"active"}'`
  return `
${create ? 'JSON required' : 'Fields that cannot be unset'}: ${selected.required || 'none'}
${create ? 'JSON optional' : 'Fields that can be unset with null'}: ${selected.optional || 'none'}
${
    create
      ? 'Optional fields may be omitted, not set to null.'
      : 'Supply one or more fields. ID cannot be updated.'
  }
Status: ${statuses}
${
    kind === 'workItem'
      ? `reviewMode: ${workItemSchema.shape.reviewMode.unwrap().options.join(', ')}
worker: {delegationId, sessionId}; sessionId is the full Pi UUID. Set worker to null to clear.
standalone: boolean; companions: array of workItem IDs.
needsHuman: boolean; only waiting with needsHuman true requests human attention.
Leaving waiting clears needsHuman. Status is not review approval.
Review handoffs must be changed with review-set or review-complete.
Approval may require a matched review-complete.\n`
      : ''
  }Fields: title, source and next are nonempty strings; statusNote is one line,
at most 240 characters. ${
    kind === 'thread'
      ? 'parent is the conceptual parent thread ID or null for a root'
        + (create ? '; omitted id is generated and status defaults to ready' : '')
      : 'thread is a thread ID; parent is a WorkItem ID'
  }.
dependsOn is an array of IDs; references is an array of nonempty strings.
IDs are strings of letters, digits, underscores or hyphens, starting with a letter or digit.
Relationships must refer to existing records and satisfy snapshot constraints.
Example: session-tracker ${example}
`
}

/*
 * Describe review payloads, excluding generated and retained fields that
 * callers do not provide when opening or completing a review.
 */
function reviewHelp(complete: boolean): string {
  const blocked = fields(blockedReview.shape)
  const revision = 'revision is a full lowercase 40- or 64-character SHA, or full base..tip.'
  if (complete) {
    return `
JSON for completing Tuicr: required handoffId, revision, tuicrPath, outcome, next; no optional fields.
JSON for completing Lumiere: required handoffId, revision, lumiere, outcome, next; no optional fields.
handoffId is a UUID; tuicrPath is absolute; next is nonempty.
outcome: ${completedReview.shape.outcome.options.join(', ')}
The handoffId, revision and tuicrPath (or complete lumiere object) must match the open review.
Outcomes set status: approved -> done, changes-requested -> ready, commented -> waiting.
${revision}
Example: session-tracker review-complete 02 '{"handoffId":"123e4567-e89b-42d3-a456-426614174000","revision":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","tuicrPath":"/tmp/review.json","outcome":"approved","next":"Follow up"}'
`
  }
  return `
JSON for blocked: required ${blocked.required}; optional ${blocked.optional}.
JSON for open Tuicr: required state, worktree, branch, revision, window, tuicrPath, checks, next; no optional fields.
JSON for open Lumiere: required state, worktree, branch, revision, window, lumiere, checks, next; no optional fields.
lumiere is {target, windowId, paneId}; target must be commit:<tip> matching a full base..tip revision, and IDs are tmux @window and %pane IDs.
worktree and tuicrPath are absolute paths; other text fields are nonempty.
${revision}
Open sets status waiting; blocked sets status blocked.
The tracker generates handoffId for an open review; retrieve it with show.
Example: session-tracker review-set 02 '{"state":"blocked","worktree":"/tmp/worktree","branch":"feature","checks":"pending","next":"Ask","reason":"Permission needed"}'
`
}

/*
 * Select the JSON payload help for the requested command.
 */
export function jsonHelp(type: string): string {
  switch (type) {
    case 'thread-create':
      return recordHelp('thread', true)
    case 'thread-update':
      return recordHelp('thread', false)
    case 'work-item-create':
      return recordHelp('workItem', true)
    case 'work-item-update':
      return recordHelp('workItem', false)
    case 'review-set':
      return reviewHelp(false)
    case 'review-complete':
      return reviewHelp(true)
    default:
      return ''
  }
}
