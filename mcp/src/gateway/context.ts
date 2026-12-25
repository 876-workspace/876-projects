import { resolveAgentType } from '@876/projects/agent-types'
import { buildFleetContext, formatFleetContext } from '@876/agent-runtime'
import {
  readProjectManifest,
  repoContractFromManifest,
} from '@876/agent-runtime'
import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import {
  cursorOf,
  fleetDigestFor,
  type FleetDigestCursor,
} from '@876/projects'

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
import { getIdentityNote } from '../format.js'
import {
  BRIEF_MIN_CHARS,
  CONTEXT_SECTIONS,
  DETAIL_MAX_CHARS,
  HEADINGS,
  SECTION_CAPS,
  TRIMMED_SUFFIX,
  findKey,
  fitSegments,
  resultText,
  stringAt,
  trimToCap,
  type ContextSection,
  type Segment,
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
import { INVALID_OUTPUT_CODE } from '../tool-output.js'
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
  fleet: z
    .string()
    .max(64)
    .describe(
      'The fleet revision from your last call. The Fleet section then returns only changes, or "No relevant changes".'
    )
    .optional(),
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
const PROJECT_UNKNOWN_BASE =
  'The project for this work is unknown. Pass project, or an issue that belongs to one.'
const projectUnknown = () => {
  const note = getIdentityNote()
  return note ? `${PROJECT_UNKNOWN_BASE} ${note}` : PROJECT_UNKNOWN_BASE
}

/** Orchestrator by session or principal role, worker by delegation grant, else agent. */
export function roleOf(deps: GatewayDeps): Role {
  const { config } = deps
  const reported = getReportedSessionRole()
  const reportedType = reported ? resolveAgentType(reported) : null
  if (
    config.principal?.role === 'orchestrator' ||
    (reportedType &&
      'type' in reportedType &&
      reportedType.type.authority === 'orchestrator')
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
  let data: unknown = projected.structuredContent ?? null
  if (
    !detail &&
    result.structuredContent &&
    typeof result.structuredContent === 'object' &&
    !Array.isArray(result.structuredContent)
  ) {
    const raw = result.structuredContent as Record<string, unknown>
    const executionId =
      typeof raw.executionId === 'string' ? raw.executionId : undefined
    if (executionId) {
      const base =
        data && typeof data === 'object' && !Array.isArray(data)
          ? (data as Record<string, unknown>)
          : {}
      data = {
        ...base,
        executionId,
      }
    }
  }
  return {
    text: resultText(result),
    data,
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

/** Digests this process has handed out, so a returned revision can be answered with changes only. */
const fleetCursors = new Map<string, FleetDigestCursor>()
const MAX_FLEET_CURSORS = 16

const MAX_CONTEXT_CHARS = 8000
const QUOTA_CAP = 1500

/** Trim `text` to at most `cap` chars using `trimToCap`'s line-boundary style. */
function trimWithinCap(text: string, cap: number): string {
  if (cap <= 0) return ''
  if (text.length <= cap) return text
  if (cap <= TRIMMED_SUFFIX.length + 1) return text.slice(0, cap)
  // `trimToCap` reserves `TRIMMED_SUFFIX.length` without the preceding `\n`, so a full-room line overshoots by 1.
  const trimmed = trimToCap(text, cap)
  return trimmed.length <= cap ? trimmed : trimToCap(text, cap - 1)
}

/**
 * Water-fill the remaining character budget across sections weighted by `SECTION_CAPS`.
 * Preserves the `assignment` section (already capped at `SECTION_CAPS.assignment`)
 * ahead of other sections whenever enough room remains for every other section to
 * render a trimmed body, so full sibling sections never chop Brief resume sections.
 */
function distributeBudget(
  blocks: readonly { name: ContextSection }[],
  lengths: readonly number[],
  budget: number
): number[] {
  const caps = [...lengths]
  const active = new Set(blocks.map((_, index) => index))
  let remaining = budget

  const assignmentIndex = blocks.findIndex((b) => b.name === 'assignment')
  const otherCount = blocks.length - (assignmentIndex >= 0 ? 1 : 0)
  const minPerOther = TRIMMED_SUFFIX.length + 20
  if (
    assignmentIndex >= 0 &&
    remaining - lengths[assignmentIndex]! >= otherCount * minPerOther
  ) {
    caps[assignmentIndex] = lengths[assignmentIndex]!
    remaining -= lengths[assignmentIndex]!
    active.delete(assignmentIndex)
  }

  while (active.size > 0) {
    let weightSum = 0
    for (const index of active) weightSum += SECTION_CAPS[blocks[index]!.name]
    let settledAny = false
    for (const index of [...active]) {
      const share = Math.floor(
        (SECTION_CAPS[blocks[index]!.name] * remaining) / weightSum
      )
      if (lengths[index]! <= share) {
        caps[index] = lengths[index]!
        remaining -= lengths[index]!
        active.delete(index)
        settledAny = true
      }
    }
    if (!settledAny) {
      for (const index of active) {
        caps[index] = Math.floor(
          (SECTION_CAPS[blocks[index]!.name] * remaining) / weightSum
        )
      }
      break
    }
  }
  return caps
}

/** Cap each section to `SECTION_CAPS`, then tighten proportionately if the whole default response exceeds `MAX_CONTEXT_CHARS`. */
function capSectionTexts(
  blocks: readonly { name: ContextSection; built: Built }[],
  firstLine: string,
  appended: CallToolResult['content'],
  extraOverhead = 0
): string[] {
  const capped = blocks.map(({ name, built: b }) =>
    trimWithinCap(b.text, SECTION_CAPS[name])
  )
  if (blocks.length === 0) return capped

  const lengths = capped.map((text) => text.length)
  const totalBody = lengths.reduce((sum, len) => sum + len, 0)
  const headingOverhead =
    blocks.reduce((sum, { name }) => sum + HEADINGS[name].length + 4, 0) +
    (blocks.length - 1) * 2
  const appendedOverhead = (appended ?? []).reduce(
    (sum, block) => sum + (block.type === 'text' ? block.text.length + 1 : 0),
    0
  )
  const budget = Math.max(
    0,
    MAX_CONTEXT_CHARS -
      (firstLine.length + 2 + headingOverhead + appendedOverhead + extraOverhead)
  )
  if (totalBody <= budget) return capped

  const caps = distributeBudget(blocks, lengths, budget)
  return blocks.map(({ built: b }, index) =>
    caps[index]! < lengths[index]!
      ? trimWithinCap(b.text, caps[index]!)
      : capped[index]!
  )
}

type Json = Record<string, unknown>

const moreCall = (tool: string, input: Json) =>
  `… (${tool} ${JSON.stringify(input)} for more)`

/** The Brief's own text as a segment, read further in parts by `projects_read`. */
function briefSegment(briefContext: unknown): Segment | undefined {
  const brief = findKey(briefContext, 'brief') as Json | undefined
  const id = stringAt(brief, ['id'])
  const body = stringAt(brief, ['bodyMarkdown'])
  if (!brief || !id || !body) return undefined
  const paths = (key: string) =>
    Array.isArray(brief[key]) ? (brief[key] as string[]).join(', ') : ''
  const head = [
    `# Brief ${String(brief.key)} — ${String(brief.title)}`,
    brief.objective ? `Objective: ${String(brief.objective)}` : '',
    paths('scopePaths') ? `Scope: ${paths('scopePaths')}` : '',
    paths('forbiddenPaths') ? `Forbidden: ${paths('forbiddenPaths')}` : '',
    '',
  ]
    .filter((line, index) => line !== '' || index === 4)
    .join('\n\n')
  return {
    text: head + body,
    floor: BRIEF_MIN_CHARS,
    more: (kept) =>
      moreCall('projects_read', {
        resource: 'brief',
        refs: [id],
        view: 'detail',
        cursor: String(Math.max(0, kept.length - head.length)),
      }),
  }
}

/** Identities and states only, for data that does not fit the detail limit. */
function leanData(data: unknown): unknown {
  if (Array.isArray(data)) return data.map(leanData)
  if (typeof data !== 'object' || data === null) return data
  const lean = projectResult(
    { content: [], structuredContent: data as Json },
    { view: 'summary' }
  ).structuredContent as Json | undefined
  const { executionId } = data as Json
  return { ...lean, ...(executionId ? { executionId } : {}) }
}

type Entry = { name: string; segments: Segment[]; data: unknown }

/**
 * Fit the sections of a detail answer: the text answer and the structured one
 * each stay within DETAIL_MAX_CHARS. Data gives way before text does.
 */
function fitDetail(
  entries: readonly Entry[],
  textOverhead: number,
  extra: Json
): { name: string; text: string; data: unknown }[] {
  const segments = entries.flatMap((entry) => entry.segments)
  const datas = entries.map((entry) => entry.data)
  const stage = entries.map(() => 0)
  const size = (value: unknown) => JSON.stringify(value)?.length ?? 0
  let budget = DETAIL_MAX_CHARS - textOverhead
  for (;;) {
    const texts = fitSegments(segments, budget)
    let next = 0
    const fitted = entries.map((entry, index) => ({
      name: entry.name,
      text: texts.slice(next, (next += entry.segments.length)).join('\n\n'),
      data: datas[index],
    }))
    const over =
      size({
        ...Object.fromEntries(
          fitted.map(({ name, text, data }) => [name, { text, data }])
        ),
        ...extra,
      }) - DETAIL_MAX_CHARS
    if (over <= 0) return fitted
    // Shrink the largest data: first to its summary, then drop it.
    const [largest] = datas
      .map((data, index) => ({ index, size: data === null ? 0 : size(data) }))
      .filter((item) => item.size > 0)
      .sort((a, b) => stage[a.index]! - stage[b.index]! || b.size - a.size)
    if (largest) {
      const { index } = largest
      datas[index] = stage[index]++ === 0 ? leanData(datas[index]) : null
    } else if (budget > 0) budget -= over
    else return fitted
  }
}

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
  // A refused Brief ends the call. An answer that only failed its schema costs
  // the assignment section, not the rest of the context.
  if (
    briefId &&
    assignment?.isError &&
    stringAt(assignment.structuredContent, ['error', 'code']) !==
      INVALID_OUTPUT_CODE
  )
    return withFirstLine(assignment, contextFirstLine([]))
  const assignmentData = assignment?.isError
    ? undefined
    : assignment?.structuredContent
  const manifestResult = readProjectManifest(process.cwd())
  const manifestOrgMismatch =
    manifestResult.status === 'ok' &&
    manifestResult.manifest.organization !== deps.config.organizationId
      ? `Project manifest (${manifestResult.path}) belongs to organization "${manifestResult.manifest.organization}", which does not match the caller's organization "${deps.config.organizationId}". Update .876/project.json to match this organization.`
      : undefined
  const manifestError =
    manifestResult.status === 'invalid'
      ? `Invalid project manifest (${manifestResult.path}): ${manifestResult.error}`
      : manifestOrgMismatch
  const manifestProject =
    manifestResult.status === 'ok' && !manifestOrgMismatch
      ? manifestResult.manifest.project
      : undefined
  const envProject = process.env.PROJECTS_PROJECT_ID?.trim() || undefined
  const issueProject =
    stringAt(findKey(assignmentData, 'issue'), ['projectId']) ??
    stringAt(findKey(assignmentData, 'issue'), ['projectKey']) ??
    stringAt(findKey(assignmentData, 'run'), ['projectId']) ??
    envProject ??
    manifestProject
  const unplanned = findKey(assignmentData, 'unplanned') === true
  const runId = unplanned ? undefined : stringAt(findKey(assignmentData, 'run'), ['id'])
  const planId =
    stringAt(findKey(assignmentData, 'brief'), ['planId']) ??
    stringAt(findKey(assignmentData, 'run'), ['planId'])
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
      if (!issueProject) {
        return manifestError ? unavailable(manifestError) : undefined
      }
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
      const resolved = await run(deps, extra, 'context.guidance', {
        repoContract: manifestOrgMismatch
          ? 'stale'
          : repoContractFromManifest(manifestResult),
        ...(issueProject ? { project: issueProject } : {}),
      })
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
      if (!issueProject) return unavailable(manifestError ?? projectUnknown())
      const results: CallToolResult[] = []
      for (const path of args.paths)
        results.push(
          (await run(deps, extra, 'context.docs', {
            project: issueProject,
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
  if (manifestOrgMismatch) {
    appended.push({ type: 'text', text: `Warning: ${manifestOrgMismatch}` })
  }
  for (const name of CONTEXT_SECTIONS) {
    if (!wanted(name)) continue
    const result =
      (await section(builders[name])) ??
      // A section the caller asked for by name must say why it is empty.
      (args.include
        ? {
            text: name === 'project' ? projectUnknown() : emptySection(name),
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

  const quota =
    role !== 'worker' && deps.readQuota && !args.include
      ? await section(async () => {
          const { text, ...data } = await deps.readQuota!()
          return { text, data, appended: [] }
        })
      : undefined

  // The fleet digest: orchestrators and agents only, never workers. Asking
  // with a revision always returns it, even when sections are narrowed.
  const fleet =
    role !== 'worker' && deps.readFleetDigest && (args.fleet || !args.include)
      ? await section(async () => {
          const digest = await deps.readFleetDigest!({
            executionId,
            projectIds: issueProject ? [issueProject] : [],
            paths: args.paths ?? [],
          })
          if (!digest) return unavailable('fleet could not be read')
          const answer = fleetDigestFor(
            digest,
            args.fleet ? fleetCursors.get(args.fleet) : undefined
          )
          fleetCursors.set(digest.revision, cursorOf(digest))
          while (fleetCursors.size > MAX_FLEET_CURSORS)
            fleetCursors.delete(fleetCursors.keys().next().value!)
          return {
            text: `revision ${answer.revision}\n${answer.text}`,
            data: {
              revision: answer.revision,
              changed: answer.changed,
              lines: answer.text.split('\n'),
            },
            appended: [],
          }
        })
      : undefined

  const outsideLine =
    role === 'orchestrator' && (args.fleet || !args.include)
      ? await deps.readOutsidePullRequests?.(issueProject).catch(() => null)
      : null

  const firstLine = contextFirstLine(blocks.map(({ name }) => name))
  const fleetText =
    [fleet?.text, outsideLine].filter(Boolean).join('\n') || undefined
  const quotaText = quota
    ? detail
      ? quota.text
      : trimWithinCap(quota.text, QUOTA_CAP)
    : undefined
  const quotaOverhead =
    (quotaText !== undefined
      ? (blocks.length > 0 ? 2 : 0) + '## Quota\n'.length + quotaText.length
      : 0) +
    (fleetText !== undefined
      ? (blocks.length > 0 ? 2 : 0) + '## Fleet\n'.length + fleetText.length
      : 0)
  const fleetContext = role !== 'worker'
    ? await deps.readFleetContext?.().catch(() => buildFleetContext(null)) ?? buildFleetContext(null)
    : undefined
  const fleetContextText = fleetContext
    ? formatFleetContext(fleetContext)
    : undefined
  let sections: { name: string; text: string; data: unknown }[]
  if (detail) {
    const entries = blocks.map(({ name, built: b }): Entry => {
      const own =
        name === 'assignment' && !assignment?.isError
          ? briefSegment(assignmentData)
          : undefined
      const rest: Segment = {
        text: b.text,
        more: () =>
          moreCall('projects_context', {
            ...(briefId ? { brief: briefId } : {}),
            view: 'detail',
            include: [name],
          }),
      }
      return { name, segments: own ? [own, rest] : [rest], data: b.data }
    })
    const textOverhead =
      firstLine.length +
      quotaOverhead +
      (fleetContextText?.length ?? 0) +
      appended.reduce(
        (sum, block) => sum + (block.type === 'text' ? block.text.length : 0),
        0
      ) +
      // Headings and the blank lines between parts.
      blocks.length * 32
    sections = fitDetail(entries, textOverhead, {
      ...(fleetText !== undefined
        ? { fleet: { text: fleetText, data: fleet?.data ?? null } }
        : {}),
      ...(quota && quotaText !== undefined
        ? { quota: { text: quotaText, data: quota.data } }
        : {}),
      ...(fleetContext ? { fleetContext } : {}),
    })
  } else {
    const texts = capSectionTexts(blocks, firstLine, appended, quotaOverhead)
    sections = blocks.map(({ name, built: b }, index) => ({
      name,
      text: texts[index]!,
      data: b.data,
    }))
  }
  const textParts = blocks.map(
    ({ name }, index) => `## ${HEADINGS[name]}\n${sections[index]!.text}`
  )
  if (fleetText !== undefined) textParts.push(`## Fleet\n${fleetText}`)
  if (quotaText !== undefined) textParts.push(`## Quota\n${quotaText}`)
  if (fleetContextText !== undefined) textParts.push(fleetContextText)
  const text = textParts.join('\n\n')
  const structuredEntries: Array<[string, { text: string; data: unknown }]> =
    sections.map(({ name, text, data }) => [name, { text, data }])
  if (fleetText !== undefined)
    structuredEntries.push([
      'fleet',
      { text: fleetText, data: fleet?.data ?? null },
    ])
  if (quota && quotaText !== undefined) {
    structuredEntries.push(['quota', { text: quotaText, data: quota.data }])
  }
  return withFirstLine(
    {
      content: [{ type: 'text', text }, ...appended],
      structuredContent: { ...Object.fromEntries(structuredEntries), ...(fleetContext ? { fleetContext } : {}) },
    },
    firstLine
  )
}

export function registerContextTool(server: McpServer, deps: GatewayDeps) {
  return registerGatewayTool(server, CONTEXT_TOOL, (args, extra) =>
    handleContext(deps, args, extra)
  )
}
