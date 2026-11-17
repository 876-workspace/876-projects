import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import {
  AGENT_INSTRUCTIONS,
  AGENT_DEFAULTS_SLUG,
  ORCHESTRATOR_DEFAULTS_SLUG,
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_DEFAULTS_SLUG,
  WORKER_INSTRUCTIONS,
} from '@876/projects/guidance/agent-instructions'

import { resolveCallerExecutionId } from '../delegate-tools.js'
import { filterFeatureInstructions } from '../feature-policy.js'
import {
  CONTEXT_SECTIONS,
  HEADINGS,
  SECTION_CAPS,
  findKey,
  resultText,
  stringAt,
  trimToCap,
  type ContextSection,
} from './context-sections.js'
import { contextFirstLine, emptySection } from './messages.js'
import { projectResult, withFirstLine, appendedContent } from './projection.js'
import {
  credentialRefusal,
  errorMessage,
  isCredentialRejected,
  withNotAuthorizedText,
} from './resolve.js'
import { getReportedSessionRole } from './session.js'
import { registerGatewayTool, type GatewayDeps } from './tool-definition.js'

export const contextInputSchema = z.strictObject({
  brief: z
    .string()
    .describe('Brief ID from your prompt or PROJECTS_BRIEF_ID.')
    .optional(),
  paths: z
    .array(z.string())
    .max(50)
    .describe(
      'Files or folders you will change; returns their docs pages, owners and Decisions.'
    )
    .optional(),
  include: z
    .array(z.enum(CONTEXT_SECTIONS))
    .describe('Sections to return. Default: every section that applies.')
    .optional(),
  view: z.enum(['summary', 'detail']).describe('Default summary.').optional(),
})

export const CONTEXT_TOOL = {
  name: 'projects_context',
  title: 'Get context',
  description:
    'Start here. One call returns what applies to you now: your session and role, your assignment (Brief, Issues, scope, verification, report contract), the project and run, the guidance that applies, and the docs pages for paths you pass. Passing a Brief joins it as an attempt.',
  annotations: {
    title: 'Get context',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: contextInputSchema,
} as const

export type ContextArgs = z.infer<typeof contextInputSchema>
type Role = 'orchestrator' | 'worker' | 'agent'

const ROLE_DEFAULTS: Record<Role, { slug: string; bundled: string }> = {
  agent: { slug: AGENT_DEFAULTS_SLUG, bundled: AGENT_INSTRUCTIONS },
  worker: { slug: WORKER_DEFAULTS_SLUG, bundled: WORKER_INSTRUCTIONS },
  orchestrator: {
    slug: ORCHESTRATOR_DEFAULTS_SLUG,
    bundled: ORCHESTRATOR_INSTRUCTIONS,
  },
}

/** Text for a section that needs an input the caller did not give. */
const PROJECT_UNKNOWN =
  'The project for this work is unknown. Pass project, or an issue that belongs to one.'

/** Orchestrator by session or principal role, worker by delegation grant, else agent. */
export function roleOf(deps: GatewayDeps): Role {
  const { config } = deps
  if (
    config.principal?.role === 'orchestrator' ||
    getReportedSessionRole() === 'orchestrator'
  )
    return 'orchestrator'
  return config.principal ? 'worker' : 'agent'
}

type Built = {
  text: string
  data: unknown
  /** Lines the wrapper chain appended after the operation's own text. */
  appended: CallToolResult['content']
}

const unavailable = (message: string): Built => ({
  text: `Unavailable: ${message}`,
  data: null,
  appended: [],
})

/** Run one operation by its legacy tool name; its fully wrapped handler runs. */
async function run(
  deps: GatewayDeps,
  extra: ServerContext,
  registeredName: string,
  input: Record<string, unknown>
): Promise<CallToolResult | undefined> {
  const op = deps.registry.byRegisteredName(registeredName)
  if (!op) return undefined
  const result = await deps.registry.dispatchOperation(op, input, extra)
  // A rejected credential is a refusal of the whole call, not a missing section.
  if (isCredentialRejected(result)) throw new CredentialRejected(result)
  return result
}

class CredentialRejected extends Error {
  constructor(readonly result: CallToolResult) {
    super('credential rejected')
  }
}

function built(result: CallToolResult, detail: boolean): Built {
  const projected = detail
    ? result
    : projectResult(
        { ...result, content: result.content ?? [] },
        {
          view: 'summary',
        }
      )
  return {
    text: resultText(result),
    data: projected.structuredContent ?? null,
    appended: appendedContent(result),
  }
}

async function section(
  work: () => Promise<Built | undefined>
): Promise<Built | undefined> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof CredentialRejected) throw error
    return unavailable(error instanceof Error ? error.message : String(error))
  }
}

const fromResult = (
  result: CallToolResult | undefined,
  detail: boolean
): Built | undefined =>
  result
    ? result.isError
      ? {
          ...unavailable(errorMessage(result)),
          appended: appendedContent(result),
        }
      : built(result, detail)
    : undefined

/** The `projects_context` handler. */
export async function handleContext(
  deps: GatewayDeps,
  args: ContextArgs,
  extra: ServerContext
): Promise<CallToolResult> {
  try {
    return await buildContext(deps, args, extra)
  } catch (error) {
    if (!(error instanceof CredentialRejected)) throw error
    return withFirstLine(
      withNotAuthorizedText(error.result, 'get', 'context'),
      contextFirstLine([])
    )
  }
}

async function buildContext(
  deps: GatewayDeps,
  args: ContextArgs,
  extra: ServerContext
): Promise<CallToolResult> {
  const refused = await credentialRefusal(deps, 'get', 'context')
  if (refused) return withFirstLine(refused, contextFirstLine([]))
  const detail = args.view === 'detail'
  const role = roleOf(deps)
  const briefId = args.brief ?? process.env.PROJECTS_BRIEF_ID
  const executionId = resolveCallerExecutionId(deps.config)
  const wanted = (name: ContextSection) =>
    args.include ? args.include.includes(name) : name !== 'handoff'

  // The assignment loads first: the other sections read ids out of it. The
  // Brief join (an attempt on the Brief) happens here, once per call.
  const needsAssignment = CONTEXT_SECTIONS.some((name) => wanted(name))
  let assignment: CallToolResult | undefined
  if (needsAssignment && (briefId || executionId))
    assignment = await run(
      deps,
      extra,
      briefId ? 'context.assignment' : 'context.execution',
      briefId ? { brief: briefId } : {}
    )
  const assignmentData = assignment?.isError
    ? undefined
    : assignment?.structuredContent
  const issueProject =
    stringAt(findKey(assignmentData, 'issue'), ['projectId']) ??
    stringAt(findKey(assignmentData, 'issue'), ['projectKey']) ??
    process.env.PROJECTS_PROJECT_ID
  const runId = stringAt(findKey(assignmentData, 'run'), ['id'])
  const planId = stringAt(findKey(assignmentData, 'run'), ['planId'])
  const phaseId = stringAt(findKey(assignmentData, 'brief'), ['phaseId'])

  const builders: Record<ContextSection, () => Promise<Built | undefined>> = {
    assignment: async () => fromResult(assignment, detail),
    project: async () => {
      if (phaseId || planId) {
        const result = await run(
          deps,
          extra,
          'context.work',
          phaseId ? { phase: phaseId } : { plan: planId }
        )
        if (result && !result.isError) return built(result, detail)
      }
      if (!issueProject) return undefined
      return fromResult(
        await run(deps, extra, 'context.project', {
          project: issueProject,
        }),
        detail
      )
    },
    run: async () =>
      runId
        ? fromResult(
            await run(deps, extra, 'context.run', { run: runId }),
            detail
          )
        : undefined,
    guidance: async () => {
      const resolved = await run(deps, extra, 'context.guidance', {})
      const defaults = ROLE_DEFAULTS[role]
      const live = await run(deps, extra, 'guidance.get', {
        slug: defaults.slug,
      })
      const body =
        live && !live.isError
          ? resultText(live)
          : filterFeatureInstructions(defaults.bundled, deps.getFeatures())
      const head =
        resolved && !resolved.isError ? resultText(resolved) : undefined
      return {
        text: [head, body].filter(Boolean).join('\n'),
        data:
          resolved && !resolved.isError ? built(resolved, detail).data : null,
        appended: [
          ...(resolved ? appendedContent(resolved) : []),
          ...(live ? appendedContent(live) : []),
        ],
      }
    },
    docs: async () => {
      if (!args.paths?.length) return undefined
      if (!issueProject) return unavailable(PROJECT_UNKNOWN)
      const results: CallToolResult[] = []
      for (const path of args.paths)
        results.push(
          (await run(deps, extra, 'context.docs', {
            projectId: issueProject,
            path,
          }))!
        )
      const ok = results.filter((r) => !r.isError)
      if (ok.length === 0) return fromResult(results[0], detail)
      return {
        text: ok.map((r) => resultText(r)).join('\n'),
        data: ok.map((r) => built(r, detail).data),
        appended: ok.flatMap((r) => appendedContent(r)),
      }
    },
    handoff: async () =>
      runId
        ? fromResult(
            await run(deps, extra, 'context.handoff', { run: runId }),
            detail
          )
        : undefined,
  }

  const blocks: { name: ContextSection; built: Built }[] = []
  const appended: NonNullable<CallToolResult['content']> = []
  for (const name of CONTEXT_SECTIONS) {
    if (!wanted(name)) continue
    const result =
      (await section(builders[name])) ??
      // A section the caller asked for by name must say why it is empty.
      (args.include
        ? {
            text: name === 'project' ? PROJECT_UNKNOWN : emptySection(name),
            data: null,
            appended: [],
          }
        : undefined)
    if (!result) continue
    blocks.push({ name, built: result })
    for (const block of result.appended ?? [])
      if (
        block.type === 'text' &&
        !appended.some(
          (seen) => seen.type === 'text' && seen.text === block.text
        )
      )
        appended.push(block)
  }

  const text = blocks
    .map(
      ({ name, built: b }) =>
        `## ${HEADINGS[name]}\n${detail ? b.text : trimToCap(b.text, SECTION_CAPS[name])}`
    )
    .join('\n\n')
  return withFirstLine(
    {
      content: [{ type: 'text', text }, ...appended],
      structuredContent: Object.fromEntries(
        blocks.map(({ name, built: b }) => [
          name,
          {
            text: detail ? b.text : trimToCap(b.text, SECTION_CAPS[name]),
            data: b.data,
          },
        ])
      ),
    },
    contextFirstLine(blocks.map(({ name }) => name))
  )
}

export function registerContextTool(server: McpServer, deps: GatewayDeps) {
  return registerGatewayTool(server, CONTEXT_TOOL, (args, extra) =>
    handleContext(deps, args, extra)
  )
}
