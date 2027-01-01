import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import {
  RECORD_HEADINGS,
  RECORD_WRITE_RULES,
  TITLE_RULE,
} from '@876/projects/work-lints'

import { compactInputSchema, type Operation } from '../operations/index.js'
import {
  DESCRIBE_FOOTER,
  DESCRIBE_RESOURCES_HEADER,
  describeActionLine,
  describeFirstLine,
  describeOperation,
  describeOperatorOnly,
  describeResourceHeading,
  describeResourceLine,
  describeWorkflows,
  unknownAction,
  unknownResource,
  workflowUnknown,
} from './messages.js'
import { withFirstLine } from './projection.js'
import { credentialRefusal, gatewayError, toolFor } from './resolve.js'
import {
  OPERATION_EXAMPLES,
  operationSummary,
  resourceSummary,
} from './summaries.js'
import {
  registerGatewayTool,
  sortActions,
  type GatewayDeps,
} from './tool-definition.js'

export const describeInputSchema = z.strictObject({
  resource: z
    .string()
    .describe('Omit to list every resource; use workflow for workflows.')
    .optional(),
  action: z
    .string()
    .describe("With resource: returns that action's input schema.")
    .optional(),
})

export const DESCRIBE_TOOL = {
  name: 'projects_describe',
  title: 'Look up operations',
  description:
    'List the resources, actions and workflows you may use, or pass a resource and action to get its input schema and an example. Describing grants no permission.',
  annotations: {
    title: 'Look up operations',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: describeInputSchema,
} as const

export type DescribeArgs = z.infer<typeof describeInputSchema>

const EXAMPLE_NONE = 'none'

const done = (
  text: string,
  structuredContent: Record<string, unknown>,
  resource?: string,
  action?: string
): CallToolResult =>
  withFirstLine(
    { content: [{ type: 'text', text }], structuredContent },
    describeFirstLine(resource, action)
  )

const fail = (result: CallToolResult, resource?: string, action?: string) =>
  withFirstLine(result, describeFirstLine(resource, action))

/** The `projects_describe` handler. */
export async function handleDescribe(
  deps: GatewayDeps,
  args: DescribeArgs,
  extra: ServerContext
): Promise<CallToolResult> {
  const refused = await credentialRefusal(
    deps,
    'describe',
    args.resource ?? 'operations'
  )
  if (refused) return fail(refused, args.resource, args.action)
  const { registry, config } = deps
  const allowed = registry.allowedFor(config, deps.getFeatures())
  const toolNames = registry.list().map((op) => op.registeredName)
  const summary = (op: Operation) => operationSummary(op, toolNames)
  const callable = allowed.filter(
    (op) => op.route === 'read' || op.route === 'write'
  )
  const workflows = allowed.filter((op) => op.route === 'workflow')
  const resources = [...new Set(callable.map((op) => op.resource))].sort()

  // No arguments: everything the caller may use. The text names each resource
  // and the data holds its actions, so neither repeats the other.
  if (!args.resource) {
    const actionsOf = (resource: string, route: 'read' | 'write') =>
      sortActions(
        callable
          .filter((op) => op.resource === resource && op.route === route)
          .map((op) => op.action)
      ).join(' ')
    const workflowNames = workflows.map((op) => op.id).sort()
    const operatorOnly = [
      ...new Set(
        registry
          .list()
          .filter((op) => op.route === 'cli')
          .map((op) => op.resource.replaceAll('_', ' '))
      ),
    ]
    const text = [
      DESCRIBE_RESOURCES_HEADER,
      ...resources.map((resource) =>
        describeResourceLine(resource, resourceSummary(resource))
      ),
      ...(workflowNames.length ? [describeWorkflows(workflowNames)] : []),
      ...(operatorOnly.length ? [describeOperatorOnly(operatorOnly)] : []),
      DESCRIBE_FOOTER,
    ].join('\n')
    return done(text, {
      resources: Object.fromEntries(
        resources.map((resource) => {
          const read = actionsOf(resource, 'read')
          const write = actionsOf(resource, 'write')
          return [
            resource,
            { ...(read ? { read } : {}), ...(write ? { write } : {}) },
          ]
        })
      ),
      workflows: workflowNames,
    })
  }

  const { resource } = args

  // `workflow` lists the workflows; with an action it describes one.
  if (resource === 'workflow') {
    if (!args.action) {
      const ordered = [...workflows].sort((a, b) => a.id.localeCompare(b.id))
      const text = [
        describeResourceHeading('workflow', resourceSummary('workflow')),
        ...ordered.map((op) =>
          describeActionLine(op.id, op.effect, summary(op))
        ),
      ].join('\n')
      return done(
        text,
        {
          resource: 'workflow',
          actions: ordered.map((op) => ({
            action: op.id,
            effect: op.effect,
            summary: summary(op),
          })),
        },
        'workflow'
      )
    }
    const op = workflows.find((candidate) => candidate.id === args.action)
    if (!op)
      return fail(
        gatewayError(
          'validation/unknown-workflow',
          workflowUnknown(args.action, workflows.map((w) => w.id).sort())
        ),
        'workflow',
        args.action
      )
    return operationResult(op, summary(op), 'workflow', args.action)
  }

  const ops = allowed.filter(
    (op) => op.resource === resource && op.route !== 'cli'
  )
  const cli = registry
    .list()
    .filter((op) => op.resource === resource && op.route === 'cli')
  if (!args.action) {
    if (ops.length === 0 && cli.length === 0)
      return fail(
        gatewayError(
          'validation/unknown-resource',
          unknownResource(resource, [...resources, 'workflow'])
        ),
        resource
      )
    const ordered = sortActions(ops.map((op) => op.action))
    const text = [
      describeResourceHeading(resource, resourceSummary(resource)),
      ...ordered.map((action) => {
        const op = ops.find((candidate) => candidate.action === action)!
        const line = describeActionLine(action, op.effect, summary(op))
        const example = OPERATION_EXAMPLES[op.id]
        return example ? `${line}\n  Example: ${example}` : line
      }),
    ].join('\n')
    return done(
      text,
      {
        resource,
        summary: resourceSummary(resource),
        actions: ordered.map((action) => {
          const op = ops.find((candidate) => candidate.action === action)!
          return {
            action,
            effect: op.effect,
            summary: summary(op),
            use: toolFor(op),
            ...(OPERATION_EXAMPLES[op.id]
              ? { example: OPERATION_EXAMPLES[op.id] }
              : {}),
          }
        }),
      },
      resource
    )
  }

  const op = ops.find((candidate) => candidate.action === args.action)
  if (!op) {
    const refused = cli.find((candidate) => candidate.action === args.action)
    if (refused)
      return fail(
        await registry.dispatch(refused.id, {}, extra),
        resource,
        args.action
      )
    if (ops.length === 0)
      return fail(
        gatewayError(
          'validation/unknown-resource',
          unknownResource(resource, [...resources, 'workflow'])
        ),
        resource,
        args.action
      )
    return fail(
      gatewayError(
        'validation/unknown-action',
        unknownAction(
          resource,
          args.action,
          sortActions(ops.map((candidate) => candidate.action))
        )
      ),
      resource,
      args.action
    )
  }
  return operationResult(op, summary(op), resource, args.action)
}

/** Records whose description follows the heading table before a write. */
const WRITTEN_RECORDS = new Set(['issue', 'goal', 'plan', 'brief', 'decision'])

const ISSUE_HEADING_KINDS = new Set(['issue', 'issue:bug', 'issue:feature'])
const ISSUE_HEADING_NOTE =
  'Other kinds of work use the type task with a workKind.'

/** The title rule, the headings of each type and an example, for a create or update. */
function writingRules(op: Operation) {
  if (
    !WRITTEN_RECORDS.has(op.resource) ||
    (op.action !== 'create' && op.action !== 'update')
  )
    return undefined
  const isIssue = op.resource === 'issue'
  const rows = Object.entries(RECORD_HEADINGS).filter(([kind]) =>
    isIssue
      ? ISSUE_HEADING_KINDS.has(kind)
      : kind === op.resource || kind.startsWith(`${op.resource}:`)
  )
  const note = isIssue ? ISSUE_HEADING_NOTE : undefined
  const lines = rows.map(([kind, rule]) => {
    const type = kind.includes(':')
      ? kind.split(':')[1]
      : isIssue
        ? 'task or no type'
        : 'any type'
    const over = rule.needsOver
      ? ` in a description over ${rule.needsOver} characters`
      : ''
    const needs = rule.needs.length
      ? `needs ${rule.needs.map((need) => need.heading).join(', ')}${over}; `
      : ''
    return `- ${type}: ${needs}sections ${rule.sections.join(', ')}. Example: ${JSON.stringify(rule.example)}`
  })
  const required = RECORD_WRITE_RULES[op.id]
  return {
    text: [
      `Title: ${TITLE_RULE}`,
      ...(required ? [`Required: ${required}`] : []),
      `Headings of ${op.resource}:`,
      ...lines,
      ...(note ? [note] : []),
    ].join('\n'),
    data: {
      title: TITLE_RULE,
      ...(required ? { required } : {}),
      headings: Object.fromEntries(
        rows.map(([kind, rule]) => [
          kind,
          {
            needs: rule.needs.map((need) => need.heading),
            ...(rule.needsOver ? { needsOver: rule.needsOver } : {}),
            sections: rule.sections,
            example: rule.example,
          },
        ])
      ),
      ...(note ? { note } : {}),
    },
  }
}

function operationResult(
  op: Operation,
  summary: string,
  resource: string,
  action: string
): CallToolResult {
  const schema = compactInputSchema(op)
  const tool = toolFor(op)
  const example = OPERATION_EXAMPLES[op.id]
  const rules = writingRules(op)
  return done(
    [
      describeOperation(
        op.id,
        op.effect,
        summary,
        tool,
        schema,
        example ?? EXAMPLE_NONE
      ),
      ...(rules ? [rules.text] : []),
    ].join('\n'),
    {
      id: op.id,
      effect: op.effect,
      summary,
      use: tool,
      inputSchema: JSON.parse(schema) as unknown,
      example: example ?? null,
      ...(rules ? { writing: rules.data } : {}),
    },
    resource,
    action
  )
}

export function registerDescribeTool(server: McpServer, deps: GatewayDeps) {
  return registerGatewayTool(server, DESCRIBE_TOOL, (args, extra) =>
    handleDescribe(deps, args, extra)
  )
}
