import { createHash } from 'node:crypto'

import { getError, type ProjectsError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { generateId } from '../../platform/ids.js'
import {
  sealImportToken,
  unsealImportToken,
  type SealedValue,
} from '../../platform/secure-field.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import type { ImportRowInput, ImportWorkItem } from './import.types.js'
import * as repository from './imports.repository.js'
import { emptyLinearRefs, type LinearRefs } from './linear-import.types.js'
import { buildPeople } from './linear-people.js'
import {
  serializeImportJob,
  type ImportJobRow,
  type PreviewRow,
  type SerializedImportJob,
} from './imports.serializers.js'
import {
  buildPreviewRows,
  importRowExternalRef,
  summarizeLinearUnmatched,
} from './imports.service.js'
import { normalizeStatus, parseUnixDate } from './mappers/normalize.js'

const log = getLogger('linear-import')

export const LINEAR_GRAPHQL_URL = 'https://api.linear.app/graphql'
export const LINEAR_IMPORT_PAGE_SIZE = 50
export const LINEAR_IMPORT_PAGES_PER_CALL = 5
const DEFAULT_RATE_LIMIT_PAUSE_SECONDS = 60

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type LinearTokenType = 'api-key' | 'oauth'

export type StartLinearImportInput = {
  token: string
  tokenType?: LinearTokenType
  projectId?: string | null
  linearWorkspaceSlug?: string | null
}

/** Entities fetched in this order; issues last so every reference exists first. */
export const LINEAR_PHASES = [
  'teams',
  'workflowStates',
  'users',
  'issueLabels',
  'projects',
  'initiatives',
  'projectMilestones',
  'cycles',
  'issues',
] as const
export type LinearPhase = (typeof LINEAR_PHASES)[number]

/**
 * Stored in ImportJob.fetchCursor, which no serializer returns. The token is
 * only ever present as an encrypted envelope and is dropped when the fetch
 * completes or fails.
 */
type FetchCursor = {
  phase: LinearPhase
  after: string | null
  tokenType: LinearTokenType
  sealedToken: SealedValue
  workspaceSlug: string | null
  counts: Partial<Record<LinearPhase, number>>
}

export class LinearProviderError extends Error {
  constructor(
    readonly code: 'projects/linear-unavailable' | 'projects/linear-unauthorized'
  ) {
    super(code)
  }
}

export class LinearRateLimitedError extends Error {
  constructor(readonly resetAt: number | null) {
    super('linear-rate-limited')
  }
}

type GraphQlError = {
  message?: string
  extensions?: { code?: string; type?: string }
}
type GraphQlPayload = {
  data?: Record<string, unknown> | null
  errors?: GraphQlError[]
}

const CONNECTION = `pageInfo { hasNextPage endCursor }`
const COMMENT_FIELDS = 'id body createdAt user { id name email }'
const ATTACHMENT_FIELDS = 'id title url'
const QUERIES: Record<LinearPhase, string> = {
  teams: `nodes { id key name private } ${CONNECTION}`,
  workflowStates: `nodes { id name type team { key } } ${CONNECTION}`,
  users: `nodes { id name email active } ${CONNECTION}`,
  issueLabels: `nodes { id name } ${CONNECTION}`,
  projects: `nodes { id name teams { nodes { key } } } ${CONNECTION}`,
  initiatives: `nodes { id name description status targetDate projects { nodes { id } } } ${CONNECTION}`,
  projectMilestones: `nodes { id name description targetDate project { id } } ${CONNECTION}`,
  cycles: `nodes { id number name startsAt endsAt team { key } } ${CONNECTION}`,
  issues: `nodes {
    id identifier title description priority estimate dueDate url
    createdAt startedAt completedAt canceledAt
    team { key } state { name type }
    assignee { id name email } creator { id name email }
    parent { id identifier }
    relations(first: 50) { nodes { type relatedIssue { identifier } } ${CONNECTION} }
    inverseRelations(first: 50) { nodes { type issue { identifier } } ${CONNECTION} }
    comments(first: 25) { nodes { ${COMMENT_FIELDS} } ${CONNECTION} }
    attachments(first: 10) { nodes { ${ATTACHMENT_FIELDS} } ${CONNECTION} }
    labels { nodes { name } }
    project { id name } projectMilestone { id name }
    cycle { id number name startsAt endsAt }
  } ${CONNECTION}`,
}

function queryFor(phase: LinearPhase): string {
  return `query Import($first: Int!, $after: String) { ${phase}(first: $first, after: $after) { ${QUERIES[phase]} } }`
}

function authorizationHeader(type: LinearTokenType, token: string): string {
  return type === 'oauth' ? `Bearer ${token}` : token
}

function resetFromHeaders(headers: Headers): number | null {
  const now = Math.floor(Date.now() / 1000)
  const retryAfter = Number(headers.get('retry-after'))
  if (Number.isFinite(retryAfter) && retryAfter > 0) return now + retryAfter
  const reset = Number(headers.get('x-ratelimit-requests-reset'))
  if (Number.isFinite(reset) && reset > 0)
    // Linear reports epoch milliseconds; accept seconds too.
    return reset > 1e11 ? Math.ceil(reset / 1000) : Math.ceil(reset)
  return null
}

function isRateLimited(errors: GraphQlError[] | undefined): boolean {
  return (errors ?? []).some(
    (error) =>
      error.extensions?.code === 'RATELIMITED' ||
      error.extensions?.type === 'ratelimited'
  )
}

function isAuthError(errors: GraphQlError[] | undefined): boolean {
  return (errors ?? []).some(
    (error) =>
      error.extensions?.code === 'AUTHENTICATION_ERROR' ||
      error.extensions?.type === 'authentication error'
  )
}

async function linearRequest(
  query: string,
  variables: Record<string, unknown>,
  authorization: string,
  signal?: AbortSignal
): Promise<GraphQlPayload> {
  let response: Response
  try {
    response = await fetch(LINEAR_GRAPHQL_URL, {
      method: 'POST',
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
        : AbortSignal.timeout(20000),
      headers: {
        authorization,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    })
  } catch {
    // The underlying error is dropped: it can echo request details.
    throw new LinearProviderError('projects/linear-unavailable')
  }
  if (response.status === 429)
    throw new LinearRateLimitedError(resetFromHeaders(response.headers))
  let payload: GraphQlPayload | null = null
  try {
    payload = (await response.json()) as GraphQlPayload
  } catch {
    payload = null
  }
  if (isRateLimited(payload?.errors))
    throw new LinearRateLimitedError(resetFromHeaders(response.headers))
  if (
    response.status === 401 ||
    response.status === 403 ||
    isAuthError(payload?.errors)
  )
    throw new LinearProviderError('projects/linear-unauthorized')
  if (!payload || (!response.ok && !payload.data))
    throw new LinearProviderError('projects/linear-unavailable')
  return payload
}

type Connection = {
  nodes: Array<Record<string, any>>
  pageInfo?: { hasNextPage?: boolean; endCursor?: string | null }
}

const COMPLETED_FIELDS: Record<string, string> = {
  relations: 'type relatedIssue { identifier }',
  inverseRelations: 'type issue { identifier }',
  comments: COMMENT_FIELDS,
  attachments: ATTACHMENT_FIELDS,
}

/** Pages every nested connection of each issue to the end before the issue is saved. */
async function completeIssueConnections(nodes: Array<Record<string, any>>, authorization: string) {
  for (const node of nodes) {
    for (const [field, selection] of Object.entries(COMPLETED_FIELDS)) {
      const connection = node[field] as Connection | undefined
      if (!connection) continue
      const seen = new Set<string>()
      while (connection.pageInfo?.hasNextPage) {
        const after = connection.pageInfo.endCursor
        if (!after || seen.has(after) || typeof node.id !== 'string')
          throw new LinearProviderError('projects/linear-unavailable')
        seen.add(after)
        const payload = await linearRequest(
          `query ImportConnection($id: String!, $first: Int!, $after: String) { issue(id: $id) { ${field}(first: $first, after: $after) { nodes { ${selection} } ${CONNECTION} } } }`,
          { id: node.id, first: LINEAR_IMPORT_PAGE_SIZE, after }, authorization
        )
        const page = (payload.data?.issue as Record<string, unknown> | undefined)?.[field] as Connection | undefined
        if (payload.errors?.length || !page || !Array.isArray(page.nodes) || !page.pageInfo)
          throw new LinearProviderError('projects/linear-unavailable')
        connection.nodes.push(...page.nodes)
        connection.pageInfo = page.pageInfo
      }
    }
  }
}

function toSeconds(value: unknown): number | null {
  return typeof value === 'string' && value !== '' ? parseUnixDate(value) : null
}

const PRIORITY: Record<number, NonNullable<ImportWorkItem['priority']>> = {
  0: 'none',
  1: 'urgent',
  2: 'high',
  3: 'medium',
  4: 'low',
}

/** Converts one Linear issue node into the shared import shape. */
export function linearIssueToWorkItem(
  node: Record<string, any>,
  workspaceSlug: string | null
): ImportWorkItem {
  const identifier = String(node.identifier ?? '')
  const url =
    typeof node.url === 'string' && /^https:\/\/linear\.app\//.test(node.url)
      ? node.url
      : workspaceSlug && identifier
        ? `https://linear.app/${encodeURIComponent(workspaceSlug)}/issue/${encodeURIComponent(identifier)}`
        : null
  const stateName: string | null = node.state?.name ?? null
  const labels: string[] = Array.isArray(node.labels?.nodes)
    ? node.labels.nodes.flatMap((label: { name?: string }) =>
        label.name ? [label.name] : []
      )
    : []
  return {
    title: String(node.title ?? ''),
    description: node.description ?? null,
    status: stateName ? normalizeStatus(stateName) : null,
    priority:
      typeof node.priority === 'number' ? (PRIORITY[node.priority] ?? null) : null,
    goalName: node.projectMilestone?.name ?? null,
    dueDate: toSeconds(node.dueDate),
    estimate: typeof node.estimate === 'number' ? node.estimate : null,
    labels: labels.length > 0 ? labels : null,
    externalRef: identifier || null,
    linear: {
      teamKey: node.team?.key ?? null,
      sourceUrl: url,
      stateName,
      projectId: node.project?.id ?? null,
      projectName: node.project?.name ?? null,
      milestoneId: node.projectMilestone?.id ?? null,
      cycleNumber:
        node.cycle?.number === undefined || node.cycle?.number === null
          ? null
          : String(node.cycle.number),
      cycleName: node.cycle?.name ?? null,
      cycleStart: toSeconds(node.cycle?.startsAt),
      cycleEnd: toSeconds(node.cycle?.endsAt),
      parentRef: node.parent?.identifier ?? null,
      relations: [
        ...(node.relations?.nodes ?? []).map((relation: any) => ({
          type: relation.type,
          targetRef: relation.relatedIssue?.identifier,
        })),
        ...(node.inverseRelations?.nodes ?? []).map((relation: any) => ({
          type: relation.type === 'blocks' ? 'blocked-by' :
            relation.type === 'duplicate' ? 'duplicated-by' : relation.type,
          targetRef: relation.issue?.identifier,
        })),
      ].filter((relation) => typeof relation.type === 'string' && typeof relation.targetRef === 'string'),
      // Only a verified email can resolve a person at commit.
      creator: node.creator?.email ?? null,
      assignee: node.assignee?.email ?? null,
      creatorId: node.creator?.id ?? null,
      assigneeId: node.assignee?.id ?? null,
      comments: (node.comments?.nodes ?? []).flatMap((comment: any) =>
        typeof comment?.id === 'string' && typeof comment.body === 'string'
          ? [{
              id: comment.id,
              body: comment.body,
              createdAt: toSeconds(comment.createdAt),
              authorId: comment.user?.id ?? null,
              authorName: comment.user?.name ?? null,
              authorEmail: comment.user?.email ?? null,
            }]
          : []
      ),
      attachments: (node.attachments?.nodes ?? []).flatMap((attachment: any) =>
        typeof attachment?.id === 'string' && typeof attachment.url === 'string'
          ? [{ id: attachment.id, title: attachment.title ?? null, url: attachment.url }]
          : []
      ),
      createdAt: toSeconds(node.createdAt),
      startedAt: toSeconds(node.startedAt),
      completedAt: toSeconds(node.completedAt),
      canceledAt: toSeconds(node.canceledAt),
    },
    warnings: node.relations?.pageInfo?.hasNextPage || node.inverseRelations?.pageInfo?.hasNextPage
      ? ['Some Linear relations were not fetched because the relation page was truncated.']
      : null,
  }
}

function readCursor(value: unknown): FetchCursor | null {
  if (typeof value !== 'object' || value === null) return null
  const cursor = value as Partial<FetchCursor>
  if (
    !cursor.phase ||
    !LINEAR_PHASES.includes(cursor.phase) ||
    typeof cursor.sealedToken !== 'object' ||
    cursor.sealedToken === null
  )
    return null
  return {
    phase: cursor.phase,
    after: cursor.after ?? null,
    tokenType: cursor.tokenType === 'oauth' ? 'oauth' : 'api-key',
    sealedToken: cursor.sealedToken,
    workspaceSlug: cursor.workspaceSlug ?? null,
    counts: cursor.counts ?? {},
  }
}

function readRefs(job: ImportJobRow): LinearRefs {
  const stored = (job.bundle as { linear?: Partial<LinearRefs> } | null)?.linear
  return { ...emptyLinearRefs(), ...(stored ?? {}) }
}

function addUnique<T extends { id: string }>(list: T[], entries: T[]): T[] {
  const known = new Set(list.map((entry) => entry.id))
  return [...list, ...entries.filter((entry) => !known.has(entry.id))]
}

/** Keeps the reference data later passes need; issues contribute the people they mention. */
export function collectRefs(
  refs: LinearRefs,
  phase: LinearPhase,
  nodes: Array<Record<string, any>>
): LinearRefs {
  const text = (value: unknown) => (typeof value === 'string' ? value : null)
  const person = (user: any) =>
    typeof user?.id === 'string'
      ? [{ id: user.id as string, name: text(user.name), email: text(user.email) }]
      : []
  const next = { ...refs }
  if (phase === 'teams')
    next.teams = addUnique(refs.teams, nodes.flatMap((node) =>
      typeof node.id === 'string' && typeof node.key === 'string'
        ? [{ id: node.id, key: node.key, name: text(node.name) ?? node.key, private: node.private === true }]
        : []))
  if (phase === 'projects')
    next.projects = addUnique(refs.projects, nodes.flatMap((node) =>
      typeof node.id === 'string' && typeof node.name === 'string'
        ? [{ id: node.id, name: node.name,
            teamKeys: (node.teams?.nodes ?? []).flatMap((team: any) => (typeof team?.key === 'string' ? [team.key] : [])) }]
        : []))
  if (phase === 'initiatives')
    next.initiatives = addUnique(refs.initiatives, nodes.flatMap((node) =>
      typeof node.id === 'string' && typeof node.name === 'string'
        ? [{ id: node.id, name: node.name, description: text(node.description),
            status: text(node.status), targetDate: toSeconds(node.targetDate),
            projectIds: (node.projects?.nodes ?? []).flatMap((project: any) => (typeof project?.id === 'string' ? [project.id] : [])) }]
        : []))
  if (phase === 'projectMilestones')
    next.milestones = addUnique(refs.milestones, nodes.flatMap((node) =>
      typeof node.id === 'string' && typeof node.name === 'string'
        ? [{ id: node.id, name: node.name, projectId: text(node.project?.id),
            description: text(node.description), targetDate: toSeconds(node.targetDate) }]
        : []))
  if (phase === 'users')
    next.users = addUnique(refs.users, nodes.flatMap(person))
  if (phase === 'issues')
    next.users = addUnique(refs.users, nodes.flatMap((node) => [
      ...person(node.assignee), ...person(node.creator),
      ...(node.comments?.nodes ?? []).flatMap((comment: any) => person(comment?.user)),
    ]))
  return next
}

function bundleRows(job: ImportJobRow): ImportRowInput[] {
  const bundle = job.bundle as { rows?: ImportRowInput[] } | null
  return Array.isArray(bundle?.rows) ? bundle.rows : []
}

function previewParts(job: ImportJobRow): {
  rows: PreviewRow[]
  notes: string[]
} {
  const preview = job.preview as {
    rows?: PreviewRow[]
    notes?: string[]
  } | null
  return {
    rows: Array.isArray(preview?.rows) ? preview.rows : [],
    notes: Array.isArray(preview?.notes) ? preview.notes : [],
  }
}

/**
 * Creates the dry-run job, seals the token into the job's cursor and fetches
 * the first bounded pages. The job stays in `preview` for the usual commit.
 */
export async function startLinearImport(
  organizationId: string,
  input: StartLinearImportInput
): Promise<ServiceResult<SerializedImportJob>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const jobId = generateId('importJob')
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const cursor: FetchCursor = {
    phase: 'teams',
    after: null,
    tokenType: input.tokenType ?? 'api-key',
    sealedToken: await sealImportToken(tenant.id, jobId, input.token),
    workspaceSlug: input.linearWorkspaceSlug ?? null,
    counts: {},
  }
  const job = await repository.createJob({
    id: jobId,
    tenantId: tenant.id,
    source: 'linear-api',
    projectId: input.projectId ?? null,
    status: 'preview',
    rowCount: 0,
    contentHash: createHash('sha256')
      .update(`linear-api:${jobId}`, 'utf8')
      .digest('hex'),
    bundle: { rows: [] },
    preview: { rows: [], notes: [] },
    unmappedFields: [],
    fetchStatus: 'fetching',
    fetchCursor: cursor,
    pausedUntil: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return advanceFetch(organizationId, tenant.id, job)
}

/** Continues a fetching or paused job; inside the rate-limit window it is a no-op. */
export async function resumeLinearImport(
  organizationId: string,
  jobId: string
): Promise<ServiceResult<SerializedImportJob>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const job = await repository.retrieveJob(tenant.id, jobId)
  if (!job || job.source !== 'linear-api' || !job.fetchStatus)
    return { data: null, error: getError('projects/import-job-not-found') }
  if (job.fetchStatus === 'complete' || job.fetchStatus === 'failed')
    return { data: serializeImportJob(job), error: null }
  if (
    job.fetchStatus === 'paused' &&
    job.pausedUntil !== null &&
    job.pausedUntil !== undefined &&
    Number(job.pausedUntil) > nowUnixSeconds()
  )
    return { data: serializeImportJob(job), error: null }
  return advanceFetch(organizationId, tenant.id, job)
}

async function failJob(
  tenantId: string,
  jobId: string
): Promise<void> {
  await repository.updateFetchProgress(tenantId, jobId, {
    fetchStatus: 'failed',
    // Clearing the cursor also discards the sealed token.
    fetchCursor: null,
    pausedUntil: null,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
}

async function advanceFetch(
  organizationId: string,
  tenantId: string,
  initial: ImportJobRow
): Promise<ServiceResult<SerializedImportJob>> {
  let job = initial
  let cursor = readCursor(job.fetchCursor)
  if (!cursor)
    return { data: null, error: getError('projects/import-job-not-ready') }
  let token: string
  try {
    token = await unsealImportToken(tenantId, job.id, cursor.sealedToken)
  } catch {
    await failJob(tenantId, job.id)
    return { data: null, error: getError('projects/linear-unauthorized') }
  }
  const authorization = authorizationHeader(cursor.tokenType, token)
  const redact = (text: string) => text.split(token).join('[redacted]')

  for (let fetched = 0; fetched < LINEAR_IMPORT_PAGES_PER_CALL; fetched++) {
    let payload: GraphQlPayload
    try {
      payload = await linearRequest(
        queryFor(cursor.phase),
        { first: LINEAR_IMPORT_PAGE_SIZE, after: cursor.after },
        authorization
      )
      if (cursor.phase === 'issues') {
        const connection = payload.data?.issues as Connection | undefined
        if (Array.isArray(connection?.nodes))
          await completeIssueConnections(connection.nodes, authorization)
      }
    } catch (error) {
      const now = nowUnixSeconds()
      if (error instanceof LinearRateLimitedError) {
        // The cursor still points at this page; nothing from it was kept.
        job = await repository.updateFetchProgress(tenantId, job.id, {
          fetchStatus: 'paused',
          pausedUntil: toDbUnixSeconds(
            Math.ceil(error.resetAt ?? now + DEFAULT_RATE_LIMIT_PAUSE_SECONDS)
          ),
          updatedAt: toDbUnixSeconds(now),
        })
        return { data: serializeImportJob(job), error: null }
      }
      await failJob(tenantId, job.id)
      log.warn({ job_id: job.id }, 'linear import fetch failed')
      return {
        data: null,
        error: getError(
          error instanceof LinearProviderError
            ? error.code
            : 'projects/linear-unavailable'
        ),
      }
    }

    const phase: LinearPhase = cursor.phase
    const workspaceSlug = cursor.workspaceSlug
    const connection = (payload.data?.[phase] ?? null) as Connection | null
    const errorNotes = (payload.errors ?? []).map(
      (error) =>
        `Linear ${phase}: ${redact(String(error.message ?? 'unknown error'))}`
    )
    if (!connection && phase === 'issues') {
      // No cursor can skip an unreadable issue page, so stop instead of looping.
      await failJob(tenantId, job.id)
      return { data: null, error: getError('projects/linear-unavailable') }
    }
    const nodes = Array.isArray(connection?.nodes) ? connection.nodes : []
    const hasMore = connection?.pageInfo?.hasNextPage === true
    const endCursor = connection?.pageInfo?.endCursor ?? null
    const existing = bundleRows(job)
    const previous = previewParts(job)
    const refs = collectRefs(readRefs(job), phase, nodes)
    let fresh: ImportRowInput[] = []
    if (phase === 'issues') {
      const known = new Set(
        existing.flatMap((row) =>
          row.kind === 'work-item' && row.workItem.externalRef
            ? [row.workItem.externalRef]
            : []
        )
      )
      fresh = nodes
        .map(
          (node): ImportRowInput => ({
            kind: 'work-item',
            workItem: linearIssueToWorkItem(node, workspaceSlug),
          })
        )
        .filter(
          (row) =>
            row.kind !== 'work-item' ||
            !row.workItem.externalRef ||
            !known.has(row.workItem.externalRef)
        )
    }
    const counts: FetchCursor['counts'] = {
      ...cursor.counts,
      [phase]: (cursor.counts[phase] ?? 0) + nodes.length,
    }
    // A reference entity that failed outright is skipped so the fetch advances.
    const phaseDone = !hasMore || !endCursor
    const nextIndex: number = LINEAR_PHASES.indexOf(phase) + 1
    const allDone: boolean = phaseDone && nextIndex >= LINEAR_PHASES.length
    const notes = [...previous.notes, ...errorNotes]
    if (allDone)
      notes.push(
        `Fetched from Linear: ${LINEAR_PHASES.map((name) => `${counts[name] ?? 0} ${name}`).join(', ')}.`
      )
    let unmatched: Awaited<ReturnType<typeof summarizeLinearUnmatched>> | null =
      null
    let people: Awaited<ReturnType<typeof buildPeople>> | null = null
    if (allDone) {
      people = await buildPeople(organizationId, refs.users)
      unmatched = await summarizeLinearUnmatched(organizationId, tenantId, [
        ...existing,
        ...fresh,
      ])
      for (const [label, entries] of [
        ['Team', unmatched.teams],
        ['workflow state', unmatched.states],
        ['person', unmatched.people],
      ] as const)
        for (const entry of entries)
          notes.push(
            `Unmatched ${label} '${entry.value}': ${entry.count} row(s).`
          )
    }
    const startIndex = existing.length
    const previewRows = buildPreviewRows(fresh, startIndex, job.projectId)
    const timestamp = toDbUnixSeconds(nowUnixSeconds())
    const nextCursor: FetchCursor | null = allDone
      ? null
      : {
          ...cursor,
          phase: phaseDone ? LINEAR_PHASES[nextIndex]! : phase,
          after: phaseDone ? null : endCursor,
          counts,
        }
    job = await repository.appendFetchPage(
      tenantId,
      job.id,
      {
        rowCount: startIndex + fresh.length,
        bundle: { rows: [...existing, ...fresh], linear: refs },
        preview: {
          rows: [...previous.rows, ...previewRows],
          notes: [...new Set(notes)],
          ...(unmatched ? { unmatched } : {}),
          ...(people ? { people } : {}),
        },
        unmappedFields: [],
        rows: fresh.map((row, offset) => ({
          id: generateId('importJobRow'),
          tenantId,
          jobId: job.id,
          rowIndex: startIndex + offset,
          kind: row.kind,
          status: previewRows[offset]?.valid ? 'pending' : 'invalid',
          externalRef: importRowExternalRef(row),
          createdAt: timestamp,
          updatedAt: timestamp,
        })),
      },
      {
        fetchStatus: allDone ? 'complete' : 'fetching',
        fetchCursor: nextCursor,
        pausedUntil: null,
        updatedAt: timestamp,
      }
    )
    if (!nextCursor) break
    cursor = nextCursor
  }
  return { data: serializeImportJob(job), error: null }
}
