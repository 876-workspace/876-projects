/**
 * Every user-visible string of the gateway tools, as functions with typed
 * placeholders. The wording follows the reviewed agent-text guidance verbatim.
 * Nothing else in the gateway writes agent-facing text; text the guidance does
 * not give is `TODO(guidance)`.
 */

import { cappedList, rankNames } from '../lenient.js'

export type OperationKind =
  'read' | 'write' | 'workflow' | 'context' | 'session'

const list = (values: readonly string[]) => values.join(', ')

/** At most 12 names, the closest to what was sent first. */
const closest = (sent: string, allowed: readonly string[]) =>
  cappedList(rankNames(sent, allowed))

const echoed = (value: string) =>
  value.length > 80 ? `${value.slice(0, 79)}…` : value

export const tryLine = (tool: string, args: unknown) =>
  `Try: ${tool} ${JSON.stringify(args)}`

export const shapeLine = (shape: { resource?: string; action?: string }) =>
  `Shape: projects_describe ${JSON.stringify(shape)}`

export const moreProblems = (count: number) => `and ${count} more problems`

/** Goes before the first line of a read that ran as something else. */
export const readAs = (
  resource: string,
  action: string,
  names: readonly string[]
) =>
  `Read as ${resource} ${action}${names.length ? ` with ${list(names)}` : ''}. `

export const limitSentTwice = (outer: number, inner: unknown) =>
  `limit: sent as limit ${outer} and in filter as ${String(inner).slice(0, 20)}; send one`

export const unknownIssueType = (type: string, types: readonly string[]) =>
  `type "${echoed(type)}" does not exist. Types: ${closest(type, types)}.`

export const workKindAdvice = (workKind: string) =>
  `Use type "task" with workKind "${workKind}".`

export const unknownResource = (resource: string, allowed: readonly string[]) =>
  `Unknown resource "${echoed(resource)}". Resources you may use: ${closest(resource, allowed)}.\n${shapeLine({})}`

export const unknownAction = (
  resource: string,
  action: string,
  allowed: readonly string[]
) =>
  `"${resource}" has no action "${echoed(action)}". Actions: ${closest(action, allowed)}.\n${shapeLine({ resource })}`

export const wrongTool = (
  resource: string,
  action: string,
  kind: OperationKind,
  tool: string
) => `${resource}.${action} is a ${kind} operation; call ${tool} instead.`

export const notAuthorized = (
  action: string,
  resource: string,
  ref: string | undefined,
  reason: string
) =>
  `You may not ${action} ${resource}${ref ? ` for ${ref}` : ''}: ${reason.replace(/[.\s]+$/, '')}. To ask for access, create an access_request.`

export const confirmRequired = (resource: string, action: string) =>
  `${resource}.${action} cannot be undone. Repeat the call with confirm: true if that is intended.`

export const BATCH_TOO_LARGE = 'Send at most 25 items per call.'

export const mixedBatchHeader = (ok: number, total: number) =>
  `${ok} of ${total} succeeded.`

export const mixedBatchLine = (
  index: number,
  ref: string | undefined,
  outcome: { ok: true; id?: string } | { ok: false; message: string }
) =>
  `${index} ${ref ?? 'new'}: ${outcome.ok ? `ok${outcome.id ? ` ${outcome.id}` : ''}` : `failed: ${outcome.message}`}`

export const DRY_RUN_HEADER = 'Dry run: nothing was written.'

export const notFound = (ref: string) => `${ref}: not found.`

export const workflowUnknown = (name: string, allowed: readonly string[]) =>
  `Unknown workflow "${echoed(name)}". Workflows: ${closest(name, allowed)}.\n${shapeLine({ resource: 'workflow' })}`

export const DUPLICATE_IDEMPOTENCY_KEY =
  'Already applied with this idempotencyKey; returning the earlier result.'

/** Text agent-text.md leaves open. Each is listed in the phase report. */
export const REVISION_NOT_SUPPORTED =
  'This operation does not check revisions; send the item without expectedRevision.'
export const FIELD_NOT_VALID_FOR_ACTION = 'Not used by this action; remove:'

// §5.1: the first line of every gateway result.

export const readFirstLine = (
  resource: string,
  action: string,
  detail: { count: number } | { ref: string }
) =>
  'ref' in detail
    ? `${resource}.${action}: ${detail.ref}`
    : `${resource}.${action}: ${detail.count} record(s)`

export const writeFirstLine = (
  resource: string,
  action: string,
  detail:
    | { ok: number; total: number }
    | {
        ref: string
        verb: 'created' | 'updated' | 'deleted' | 'linked' | 'done'
      },
  dryRun = false
) =>
  `${resource}.${action}: ${
    'verb' in detail
      ? `${detail.ref} ${detail.verb}`
      : `${detail.ok} of ${detail.total} succeeded`
  }${dryRun ? ' (dry run)' : ''}`

export const workflowFirstLine = (
  name: string,
  state: 'done' | 'started' | 'previewed' | 'failed'
) => `${name}: ${state}`

export const contextFirstLine = (sections: readonly string[]) =>
  `context: ${list(sections)}`

const SECTION_NEEDS: Record<string, string> = {
  assignment: 'a Brief or an Execution',
  run: 'a Run, which comes from a Brief',
  handoff: 'a Run, which comes from a Brief',
  docs: 'paths',
}

/** A requested context section that had nothing to return, and why. */
export const emptySection = (name: string) =>
  `${name}: nothing to show. It needs ${SECTION_NEEDS[name] ?? 'more input'}. Pass brief or paths.`

export const sessionFirstLine = (action: string, title: string) =>
  `session.${action}: ${title}`

export const describeFirstLine = (resource?: string, action?: string) =>
  `describe: ${resource ?? 'all'}${action ? `.${action}` : ''}`

// §4: projects_describe output.

export const DESCRIBE_RESOURCES_HEADER =
  'Resources you may use (read: projects_read · write: projects_write):'
export const DESCRIBE_FOOTER =
  'Pass resource for its actions, and action for an input schema.'

const MAX_LISTED_SUMMARY = 60

/** One line of the full listing; the leading article costs room and says nothing. */
export const describeResourceLine = (resource: string, summary: string) => {
  const bare = summary.replace(/^(?:A|An|The) /, '')
  return `${resource}: ${bare.slice(0, MAX_LISTED_SUMMARY)}`
}

export const describeWorkflows = (names: readonly string[]) =>
  `Workflows (projects_workflow): ${list(names)}`

export const describeOperatorOnly = (nouns: readonly string[]) =>
  `Operator-only (eight76 CLI): ${nouns.join(', ')}`

export const describeResourceHeading = (resource: string, summary: string) =>
  `${resource} — ${summary}`

export const describeActionLine = (
  action: string,
  effect: 'read' | 'write' | 'destructive',
  summary: string
) => `${action} (${effect}) — ${summary}`

export const describeOperation = (
  id: string,
  effect: 'read' | 'write' | 'destructive',
  summary: string,
  tool: string,
  schema: string,
  example: string
) =>
  `${id} (${effect}) — ${summary}\nUse: ${tool}\nInput (JSON Schema):\n${schema}\nExample:\n${example}`

export const REF_NOT_SUPPORTED =
  'This operation takes no refs; put identifiers in filter or input.'
export const refNotUsedByCreate = (resource: string) =>
  `${resource}.create takes no ref: the new record gets its own key. Send the item without ref and name related records in input.`
export const refSentTwice = (ref: string, field: string, value: unknown) =>
  `ref "${echoed(ref)}" and input.${field} "${echoed(String(value))}" differ; send one.`
