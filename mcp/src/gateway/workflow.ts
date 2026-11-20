import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import {
  processIdempotencyStore,
  type IdempotencyStore,
} from './idempotency.js'
import {
  DRY_RUN_HEADER,
  DUPLICATE_IDEMPOTENCY_KEY,
  confirmRequired,
  workflowFirstLine,
  workflowUnknown,
} from './messages.js'
import { withFirstLine } from './projection.js'
import { errorMessage, gatewayError, withNotAuthorizedText } from './resolve.js'
import {
  looseObject,
  registerGatewayTool,
  type GatewayDeps,
} from './tool-definition.js'

export const workflowInputSchema = z.strictObject({
  name: z.string().describe('Workflow name.'),
  input: looseObject('Workflow input; see projects_describe.').optional(),
  dryRun: z.boolean().describe('Preview without changing anything.').optional(),
  idempotencyKey: z.string().optional(),
  confirm: z
    .boolean()
    .describe('Required for irreversible workflows.')
    .optional(),
})

export const WORKFLOW_TOOL = {
  name: 'projects_workflow',
  title: 'Run workflow',
  description:
    'Run a named multi-step operation, e.g. delegate.start, docs.check, docs.write, execution.report, plan.import. projects_describe(resource: "workflow") lists them. dryRun previews what would change.',
  annotations: {
    title: 'Run workflow',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: workflowInputSchema,
} as const

export type WorkflowArgs = z.infer<typeof workflowInputSchema>

/** Workflows that cannot be undone and so need `confirm: true`. */
const CONFIRM_WORKFLOWS = new Set([
  'delegate.cancel',
  'docs.delete',
  'plan.supersede',
  'run.complete',
  'execution.report_promote',
])

/** Workflows whose native `dryRun` defaults to `true` when omitted. */
const DEFAULT_DRY_RUN_WORKFLOWS = new Set(['plan.reconcile'])

type Json = Record<string, unknown>

/** The `projects_workflow` handler. */
export async function handleWorkflow(
  deps: GatewayDeps,
  args: WorkflowArgs,
  extra: ServerContext,
  store: IdempotencyStore = processIdempotencyStore
): Promise<CallToolResult> {
  const { name } = args
  const op = deps.registry.get(name)
  if (!op || op.route !== 'workflow') {
    const names = deps.registry
      .allowedFor(deps.config, deps.getFeatures())
      .filter((candidate) => candidate.route === 'workflow')
      .map((candidate) => candidate.id)
      .sort()
    return withFirstLine(
      gatewayError('validation/unknown-workflow', workflowUnknown(name, names)),
      workflowFirstLine(name, 'failed')
    )
  }
  if (CONFIRM_WORKFLOWS.has(name) && args.confirm !== true)
    return withFirstLine(
      gatewayError(
        'validation/confirm-required',
        confirmRequired(name.split('.')[0]!, name.split('.').slice(1).join('.'))
      ),
      workflowFirstLine(name, 'failed')
    )

  const rawInput = (args.input ?? {}) as Json
  const defaultDryRun = DEFAULT_DRY_RUN_WORKFLOWS.has(name)
  const dryRun =
    args.dryRun === true
      ? true
      : args.dryRun === false
        ? rawInput.dryRun === true
        : typeof rawInput.dryRun === 'boolean'
          ? rawInput.dryRun
          : defaultDryRun
  const key =
    args.idempotencyKey && !dryRun
      ? store.keyFor(args.idempotencyKey, 'workflow', name, args.input ?? {})
      : undefined
  const earlier = key ? store.get(key) : undefined
  if (earlier) {
    const [first, ...rest] = earlier.content ?? []
    const body = first && first.type === 'text' ? first.text : ''
    const [line, ...lines] = body.split('\n')
    return {
      ...earlier,
      content: [
        {
          type: 'text',
          text: [line, DUPLICATE_IDEMPOTENCY_KEY, ...lines].join('\n'),
        },
        ...rest,
      ],
    }
  }

  const input =
    args.confirm === true &&
    'confirm' in op.inputSchema.shape &&
    rawInput.confirm === undefined
      ? { ...rawInput, confirm: true }
      : rawInput
  const native = ['dryRun', 'preview'].find(
    (field) => field in op.inputSchema.shape
  )
  let output: CallToolResult
  if (dryRun && !native) {
    const checked = await deps.registry.validate(op.id, input)
    output = checked.ok
      ? withFirstLine(
          {
            content: [
              {
                type: 'text',
                text: `${DRY_RUN_HEADER}\n${JSON.stringify(checked.value)}`,
              },
            ],
            structuredContent: { dryRun: true, input: checked.value },
          },
          workflowFirstLine(name, 'previewed')
        )
      : withFirstLine(
          {
            ...checked.result,
            content: [
              { type: 'text', text: errorMessage(checked.result) },
              ...(checked.result.content ?? []).slice(1),
            ],
          },
          workflowFirstLine(name, 'failed')
        )
  } else {
    const [resource, ...action] = name.split('.')
    const dispatchedInput = native
      ? args.dryRun !== undefined
        ? { ...input, [native]: dryRun }
        : defaultDryRun && input[native] === undefined
          ? { ...input, [native]: true }
          : input
      : input
    const result = withNotAuthorizedText(
      await deps.registry.dispatch(op.id, dispatchedInput, extra),
      action.join('.'),
      resource!
    )
    const state = result.isError
      ? 'failed'
      : dryRun
        ? 'previewed'
        : name === 'delegate.start'
          ? 'started'
          : 'done'
    output = withFirstLine(result, workflowFirstLine(name, state))
    if (dryRun && !result.isError)
      output = {
        ...output,
        content: [
          {
            type: 'text',
            text:
              output.content?.[0]?.type === 'text'
                ? output.content[0].text.replace(
                    /^(.*)\n/,
                    `$1\n${DRY_RUN_HEADER}\n`
                  )
                : DRY_RUN_HEADER,
          },
          ...(output.content ?? []).slice(1),
        ],
      }
  }
  if (key && !output.isError) store.set(key, output)
  return output
}

export function registerWorkflowTool(
  server: McpServer,
  deps: GatewayDeps,
  store: IdempotencyStore = processIdempotencyStore
) {
  return registerGatewayTool(server, WORKFLOW_TOOL, (args, extra) =>
    handleWorkflow(deps, args, extra, store)
  )
}
