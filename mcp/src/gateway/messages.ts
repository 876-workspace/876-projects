/**
 * Every user-visible string of the gateway tools, as functions with typed
 * placeholders. The wording follows the reviewed agent-text guidance verbatim.
 * Nothing else in the gateway writes agent-facing text; text the guidance does
 * not give is `TODO(guidance)`.
 */

export type OperationKind =
  'read' | 'write' | 'workflow' | 'context' | 'session'

const list = (values: readonly string[]) => values.join(', ')

export const unknownResource = (resource: string, allowed: readonly string[]) =>
  `Unknown resource "${resource}". Resources you may use: ${list(allowed)}.`

export const unknownAction = (
  resource: string,
  action: string,
  allowed: readonly string[]
) => `"${resource}" has no action "${action}". Actions: ${list(allowed)}.`

export const ISSUE_SEARCH_NEEDS_TEXT =
  'Issue search needs the text in filter q (or query).'

/** How to search a resource that has no search action of its own. */
export const searchWithList = (
  textFilter: string | undefined,
  filters: readonly string[]
) =>
  textFilter
    ? `Use action "list" with filter ${textFilter}.`
    : `Use action "list"; it has no text filter${filters.length ? ` (filters: ${list(filters)})` : ''}.`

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
  `Unknown workflow "${name}". Workflows: ${list(allowed)}.`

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
export const DESCRIBE_FOOTER = 'Pass resource and action for an input schema.'

export const describeResourceLine = (
  resource: string,
  summary: string,
  read: readonly string[],
  write: readonly string[]
) =>
  `${resource} — ${summary} — read: ${list(read)}${write.length ? ` · write: ${list(write)}` : ''}`

export const describeWorkflows = (names: readonly string[]) =>
  `Workflows (projects_workflow): ${list(names)}`

export const describeOperatorOnly = (
  entries: readonly { noun: string; command: string }[]
) =>
  `Operator-only (eight76 CLI): ${entries.map((e) => `${e.noun} → ${e.command}`).join(', ')}`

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

export const createRefNotSupported = (operation: string) =>
  `${operation} takes no item ref. Remove ref and put identifiers in input.`

export const CREATE_REF_CONFLICT =
  'The item ref and input name different records. Name the record once.'

export const REF_NOT_SUPPORTED =
  'This operation takes no refs; put identifiers in filter or input.'
