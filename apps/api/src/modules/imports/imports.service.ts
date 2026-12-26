import { createHash } from 'node:crypto'

import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import * as time from '../time/index.js'
import * as workStructure from '../work-structure/index.js'
import { resolveUserByGitHubId } from '../code/index.js'
import type { ProjectListScope } from '../software/project-access.js'
import * as repository from './imports.repository.js'
import { catchUpLinearIssue, markLinearIssueSynced } from './linear-catchup.js'
import {
  readPeople,
  type LinearPerson,
  type LinearRefs,
  type ReportOutcome,
} from './linear-import.types.js'
import { runLinearPass2, type Pass2Item } from './linear-pass2.js'
import { findLinearPrivacyWidening } from './linear-privacy.js'
import { ReportBuilder, parseReport } from './linear-report.js'
import {
  resolveLinearWorkflowState,
  resolveVerifiedUserByEmail,
} from './linear-resolve.js'
import type {
  CreateImportJobBody,
  ListImportJobsQuery,
} from './imports.schemas.js'
import {
  serializeImportJob,
  serializeImportJobRow,
  type PreviewRow,
  type SerializedImportJob,
  type SerializedImportJobRow,
} from './imports.serializers.js'
import type {
  ImportBundle,
  ImportRowInput,
  ImportWorkItem,
  ImportSource,
  MapperResult,
} from './import.types.js'
import { mapGenericCsv } from './mappers/csv-mapper.js'
import { mapAsanaCsv } from './mappers/asana-csv.js'
import { mapJiraCsv } from './mappers/jira-csv.js'
import { mapJiraJson } from './mappers/jira-json.js'
import { mapLinearCsv } from './mappers/linear-csv.js'
import { mapTrelloJson } from './mappers/trello-json.js'
import { mapZohoCsv } from './mappers/zoho-csv.js'
import { mapGitHubIssues } from './mappers/github-issues.js'
import { isKnownStatus } from './mappers/normalize.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024
export const IMPORT_COMMIT_BATCH_SIZE = 200

const log = getLogger('imports')

const MAPPERS: Record<ImportSource, (text: string) => MapperResult> = {
  csv: mapGenericCsv,
  'jira-csv': mapJiraCsv,
  'jira-json': mapJiraJson,
  'linear-csv': mapLinearCsv,
  'trello-json': mapTrelloJson,
  'asana-csv': mapAsanaCsv,
  'zoho-csv': mapZohoCsv,
  'github-issues': mapGitHubIssues,
  // Fetched through linear-import-provider, never parsed from an upload.
  'linear-api': () => {
    throw new Error('linear-api jobs are created by the Linear provider')
  },
}

type TenantResolution =
  | { tenant: { id: string }; error: null }
  | { tenant: null; error: ProjectsError }

async function resolveTenant(
  organizationId: string
): Promise<TenantResolution> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

function validateRow(
  row: ImportRowInput,
  jobProjectId: string | null
): string[] {
  const errors: string[] = []
  if (row.kind === 'work-item') {
    const item = row.workItem
    if (item.title.trim() === '') errors.push('title is required.')
    if (
      item.status !== null &&
      item.status !== undefined &&
      !isKnownStatus(item.status)
    )
      errors.push(`status '${item.status}' is not a valid key.`)
    if (
      item.estimate !== null &&
      item.estimate !== undefined &&
      (!Number.isInteger(item.estimate) || item.estimate < 0)
    )
      errors.push('estimate must be a non-negative integer.')
    if (
      item.dueDate !== null &&
      item.dueDate !== undefined &&
      !Number.isInteger(item.dueDate)
    )
      errors.push('dueDate must be a unix timestamp.')
    return errors
  }
  const entry = row.timeEntry
  if (entry.userId.trim() === '') errors.push('userId is required.')
  if (entry.startedAt === null || entry.startedAt === undefined)
    errors.push('startedAt is required.')
  if (
    entry.startedAt !== null &&
    entry.startedAt !== undefined &&
    entry.endedAt !== null &&
    entry.endedAt !== undefined &&
    entry.endedAt < entry.startedAt
  )
    errors.push('endedAt must be at or after startedAt.')
  if ((entry.projectId ?? jobProjectId ?? entry.projectKey ?? null) === null)
    errors.push('project is required: set a job projectId or a row project.')
  return errors
}

/** Per-row import report entries: GitHub assignees that map to no user. */
function rowWarnings(row: ImportRowInput): string[] {
  if (row.kind !== 'work-item') return []
  return [
    ...(row.workItem.warnings ?? []),
    ...(row.workItem.unmappedAssignees ?? []).map(
      (assignee) =>
        `Unmapped GitHub assignee '${assignee.login ?? assignee.githubUserId ?? 'unknown'}' left unassigned.`
    ),
  ]
}

function rowTitle(row: ImportRowInput): string {
  return row.kind === 'work-item'
    ? row.workItem.title
    : (row.timeEntry.note ?? row.timeEntry.userId)
}

function rowExternalRef(row: ImportRowInput): string | null {
  return row.kind === 'work-item'
    ? (row.workItem.externalRef ?? null)
    : (row.timeEntry.externalRef ?? null)
}

/** Dry-run preview rows: validation errors block a row, warnings only report. */
export function buildPreviewRows(
  rows: ImportRowInput[],
  startIndex: number,
  projectId: string | null,
  errorByRow: Map<number, string[]> = new Map()
): PreviewRow[] {
  return rows.map((row, offset) => {
    const rowIndex = startIndex + offset
    const errors = [
      ...(errorByRow.get(rowIndex) ?? []),
      ...validateRow(row, projectId),
    ]
    return {
      rowIndex,
      kind: row.kind,
      title: rowTitle(row),
      valid: errors.length === 0,
      errors,
      warnings: rowWarnings(row),
    }
  })
}

/**
 * ExternalWorkItemLink.url is required, but a CSV without a workspace slug has
 * no real Linear URL. This non-http form is stored instead of an invented
 * https URL; consumers must only render http(s) URLs as links.
 */
export function linearIdentifierOnlyUrl(identifier: string): string {
  return `linear://issue/${encodeURIComponent(identifier)}`
}

/** Builds https://linear.app/<slug>/issue/<ID> for rows that carry no URL. */
export function applyLinearWorkspaceSlug(
  rows: ImportRowInput[],
  slug: string | null | undefined
): void {
  if (!slug) return
  for (const row of rows) {
    if (row.kind !== 'work-item') continue
    const item = row.workItem
    if (!item.externalRef || !item.linear || item.linear.sourceUrl) continue
    item.linear.sourceUrl = `https://linear.app/${encodeURIComponent(slug)}/issue/${encodeURIComponent(item.externalRef)}`
  }
}

export function importRowExternalRef(row: ImportRowInput): string | null {
  return rowExternalRef(row)
}

export async function createJob(
  organizationId: string,
  body: CreateImportJobBody
): Promise<ServiceResult<SerializedImportJob>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (Buffer.byteLength(body.content, 'utf8') > MAX_IMPORT_BYTES)
    return { data: null, error: getError('projects/import-too-large') }
  const contentHash = createHash('sha256')
    .update(body.content, 'utf8')
    .digest('hex')
  if (body.source === 'linear-csv') {
    const existing = await repository.findLinearFileJob(
      resolved.tenant.id,
      body.projectId ?? null,
      contentHash
    )
    if (existing) return { data: serializeImportJob(existing), error: null }
  }
  const mapper = MAPPERS[body.source]
  let mapped: MapperResult
  try {
    if (body.source === 'github-issues') {
      const userLinks = await prisma.gitHubUserLink.findMany({
        where: { tenantId: resolved.tenant.id },
      })
      const userMapping: Record<string, string> = {}
      for (const link of userLinks) {
        userMapping[link.githubUserId] = link.userId
      }
      mapped = mapGitHubIssues(body.content, {
        repositoryId: body.repositoryId ?? null,
        userMapping,
      })
    } else {
      mapped = mapper(body.content)
    }
  } catch {
    return { data: null, error: getError('projects/import-parse-failed') }
  }
  let unmatched: LinearUnmatched | null = null
  if (body.source === 'linear-csv') {
    applyLinearWorkspaceSlug(mapped.bundle.rows, body.linearWorkspaceSlug)
    unmatched = await summarizeLinearUnmatched(
      organizationId,
      resolved.tenant.id,
      mapped.bundle.rows
    )
    for (const [label, entries] of [
      ['Team', unmatched.teams],
      ['workflow state', unmatched.states],
      ['person', unmatched.people],
    ] as const)
      for (const entry of entries)
        mapped.notes.push(
          `Unmatched ${label} '${entry.value}': ${entry.count} row(s).`
        )
  }
  const bundle: ImportBundle = mapped.bundle
  const errorByRow = new Map<number, string[]>()
  for (const rowError of mapped.rowErrors) {
    const list = errorByRow.get(rowError.rowIndex) ?? []
    list.push(rowError.message)
    errorByRow.set(rowError.rowIndex, list)
  }
  const preview = buildPreviewRows(
    bundle.rows,
    0,
    body.projectId ?? null,
    errorByRow
  )
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const jobId = generateId('importJob')
  const tenantId = resolved.tenant.id
  const saved = await repository.createJob({
    id: jobId,
    tenantId,
    source: body.source,
    projectId: body.projectId ?? null,
    status: 'preview',
    rowCount: bundle.rows.length,
    contentHash,
    bundle: { rows: bundle.rows },
    preview: {
      rows: preview,
      notes: mapped.notes,
      ...(unmatched ? { unmatched } : {}),
    },
    unmappedFields: mapped.unmappedFields,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  await repository.createJobRows(
    bundle.rows.map((row, rowIndex) => ({
      id: generateId('importJobRow'),
      tenantId,
      jobId,
      rowIndex,
      kind: row.kind,
      status: (preview[rowIndex]?.valid ?? false) ? 'pending' : 'invalid',
      externalRef: rowExternalRef(row),
      createdAt: timestamp,
      updatedAt: timestamp,
    }))
  )
  const job = saved
  log.info(
    {
      job_id: jobId,
      source: body.source,
      rows: bundle.rows.length,
      invalid: preview.filter((row) => !row.valid).length,
    },
    'imports.job_created'
  )
  return { data: serializeImportJob(job), error: null }
}

export async function listJobs(
  organizationId: string,
  query: ListImportJobsQuery,
  listScope?: ProjectListScope
): Promise<ServiceResult<SerializedImportJob[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const rows = await repository.listJobs(resolved.tenant.id, {
    status: query.status,
    limit: query.limit ?? 25,
    ...(listScope ? { listScope } : {}),
  })
  return { data: rows.map(serializeImportJob), error: null }
}

export async function retrieveJob(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedImportJob>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await repository.retrieveJob(resolved.tenant.id, id)
  if (!row)
    return { data: null, error: getError('projects/import-job-not-found') }
  return { data: serializeImportJob(row), error: null }
}

export async function listJobRows(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedImportJobRow[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const job = await repository.retrieveJob(resolved.tenant.id, id)
  if (!job)
    return { data: null, error: getError('projects/import-job-not-found') }
  const rows = await repository.listJobRows(job.id)
  return { data: rows.map(serializeImportJobRow), error: null }
}

type StoredBundleRow = ImportRowInput & { rowIndex?: number }

function storedRows(bundle: unknown): StoredBundleRow[] {
  if (typeof bundle !== 'object' || bundle === null) return []
  const rows = (bundle as Record<string, unknown>).rows
  return Array.isArray(rows) ? (rows as StoredBundleRow[]) : []
}

export async function commitJob(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedImportJob>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const job = await repository.retrieveJob(resolved.tenant.id, id)
  if (!job)
    return { data: null, error: getError('projects/import-job-not-found') }
  if (job.status !== 'preview' && job.status !== 'partial')
    return { data: null, error: getError('projects/import-job-not-ready') }
  // A provider fetch that is still running, paused or failed has an incomplete
  // bundle; committing it would import a partial repository silently.
  if (job.fetchStatus && job.fetchStatus !== 'complete')
    return { data: null, error: getError('projects/import-job-not-ready') }
  const isLinearApi = job.source === 'linear-api'
  const refs = (job.bundle as { linear?: LinearRefs } | null)?.linear ?? null
  const people = isLinearApi ? readPeople(job.preview) : []
  if (isLinearApi && refs) {
    const widening = await findLinearPrivacyWidening(
      resolved.tenant.id,
      job.projectId,
      refs,
      storedRows(job.bundle) as ImportRowInput[]
    )
    if (widening.length > 0)
      return {
        data: null,
        error: getError('projects/import-privacy-widened', {
          description: widening.join(' '),
        }),
      }
  }
  const previousPreview =
    typeof job.preview === 'object' && job.preview !== null
      ? (job.preview as Record<string, unknown>)
      : {}
  const report = new ReportBuilder(parseReport(previousPreview.report))
  await repository.updateJob(job.id, {
    status: 'committing',
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  const persistedRows = await repository.listJobRows(job.id)
  const bundleRows = storedRows(job.bundle)
  let successCount = persistedRows.filter(
    (row) => row.status === 'succeeded'
  ).length
  let failureCount = 0
  const importedIds = new Map<number, string>()
  if (isLinearApi)
    for (const row of persistedRows)
      if (row.status === 'invalid')
        report.record(
          'issues',
          row.externalRef ?? String(row.rowIndex),
          'failed',
          'The source row failed validation.'
        )
  const committable = persistedRows.filter(
    (row) => row.status === 'pending' || row.status === 'failed'
  )
  for (
    let offset = 0;
    offset < committable.length;
    offset += IMPORT_COMMIT_BATCH_SIZE
  ) {
    const batch = committable.slice(offset, offset + IMPORT_COMMIT_BATCH_SIZE)
    for (const persisted of batch) {
      if (persisted.status === 'succeeded') continue
      const input = bundleRows[persisted.rowIndex]
      if (!input) {
        failureCount += 1
        await repository.updateJobRow(persisted.id, {
          status: 'failed',
          error: {
            code: 'projects/invalid-request',
            message: 'Row payload is missing.',
          },
          updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        })
        continue
      }
      const committed = await commitRow(
        organizationId,
        resolved.tenant.id,
        job.projectId,
        input,
        people
      )
      const issueRef = persisted.externalRef ?? String(persisted.rowIndex)
      if (!committed.error && committed.outcome === 'conflict') {
        failureCount += 1
        report.record(
          'issues',
          issueRef,
          'conflict',
          'Edited in 876 since the import; not updated.'
        )
        await repository.updateJobRow(persisted.id, {
          status: 'failed',
          createdId: committed.createdId,
          error: {
            code: 'projects/import-conflict',
            message: 'Edited in 876 since the import; not updated.',
          },
          updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        })
        continue
      }
      if (committed.error) {
        if (isLinearApi)
          report.record('issues', issueRef, 'failed', committed.error.message)
        failureCount += 1
        await repository.updateJobRow(persisted.id, {
          status: 'failed',
          error: {
            code: committed.error.code,
            message: committed.error.message,
          },
          updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        })
      } else {
        successCount += 1
        if (isLinearApi) {
          const outcome: ReportOutcome =
            committed.outcome === 'updated'
              ? 'updated'
              : committed.outcome === 'unchanged'
                ? 'skipped'
                : 'created'
          report.record(
            'issues',
            issueRef,
            outcome,
            outcome === 'skipped' ? 'No changes in Linear.' : undefined
          )
        }
        importedIds.set(persisted.rowIndex, committed.createdId)
        await repository.updateJobRow(persisted.id, {
          status: 'succeeded',
          createdId: committed.createdId,
          error: committed.warnings?.length
            ? {
                code: 'projects/import-row-warning',
                message: committed.warnings.join(' '),
              }
            : null,
          updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        })
      }
    }
  }
  // Parent rows may appear after their children. Resolve them only after every
  // issue has had an opportunity to be created.
  for (const persisted of persistedRows) {
    const input = bundleRows[persisted.rowIndex]
    const createdId = importedIds.get(persisted.rowIndex)
    if (!createdId || input?.kind !== 'work-item' || !input.workItem.linear)
      continue
    const problems: string[] = []
    const ref = persisted.externalRef ?? String(persisted.rowIndex)
    if (input.workItem.linear.parentRef) {
      const sourceId = `${ref}:parent:${input.workItem.linear.parentRef}`
      const parent = await issues.resolveIssue(
        resolved.tenant.id,
        input.workItem.linear.parentRef
      )
      const result = parent
        ? await issues.update(organizationId, createdId, {
            parentIssueId: parent.id,
          })
        : { error: getError('projects/issue-not-found') }
      if (result.error) {
        problems.push(
          `Parent ${input.workItem.linear.parentRef}: ${result.error.message}`
        )
        report.record('relations', sourceId, 'failed', result.error.message)
      } else report.record('relations', sourceId, 'created')
    }
    for (const relation of input.workItem.linear.relations ?? []) {
      const sourceId = `${ref}:${relation.type}:${relation.targetRef}`
      const target = await issues.resolveIssue(
        resolved.tenant.id,
        relation.targetRef
      )
      if (!target || target.id === createdId) {
        problems.push(
          `Unresolved Linear relation ${relation.type} to ${relation.targetRef}.`
        )
        report.record(
          'relations',
          sourceId,
          'failed',
          'The related issue was not imported.'
        )
        continue
      }
      const blocking =
        relation.type === 'blocks' || relation.type === 'blocked-by'
      const type =
        relation.type === 'related'
          ? 'relates-to'
          : relation.type === 'duplicate' || relation.type === 'duplicated-by'
            ? 'duplicates'
            : null
      if (!type && !blocking) {
        problems.push(
          `Unsupported Linear relation ${relation.type} to ${relation.targetRef}.`
        )
        report.record(
          'relations',
          sourceId,
          'unsupported',
          `Relation type '${relation.type}' has no 876 equivalent.`
        )
        continue
      }
      const reverse =
        relation.type === 'blocked-by' || relation.type === 'duplicated-by'
      const from = reverse ? target.id : createdId
      const to = reverse ? createdId : target.id
      if (blocking)
        await issues.importIssueDependency(resolved.tenant.id, from, to)
      else await issues.importIssueRelation(resolved.tenant.id, from, to, type!)
      report.record('relations', sourceId, 'created')
    }
    if (problems.length) {
      successCount -= 1
      failureCount += 1
      await repository.updateJobRow(persisted.id, {
        status: 'failed',
        createdId,
        error: {
          code: 'projects/import-row-warning',
          message: problems.join(' '),
        },
        updatedAt: toDbUnixSeconds(nowUnixSeconds()),
      })
    }
  }
  if (isLinearApi && refs) {
    const items: Pass2Item[] = persistedRows.flatMap((persisted) => {
      const input = bundleRows[persisted.rowIndex]
      const issueId = importedIds.get(persisted.rowIndex) ?? persisted.createdId
      return issueId &&
        persisted.externalRef &&
        input?.kind === 'work-item' &&
        input.workItem.linear
        ? [
            {
              ref: persisted.externalRef,
              issueId,
              linear: input.workItem.linear,
            },
          ]
        : []
    })
    await runLinearPass2({
      organizationId,
      tenantId: resolved.tenant.id,
      refs,
      people,
      report,
      items,
    })
    // Pass 2 touched Issues through their service; that is not a local edit.
    for (const item of items)
      await markLinearIssueSynced(resolved.tenant.id, item.issueId)
  }
  if (isLinearApi)
    await repository.updateJobPreview(
      resolved.tenant.id,
      job.id,
      { ...previousPreview, report: report.build(nowUnixSeconds()) },
      toDbUnixSeconds(nowUnixSeconds())
    )
  const updated = await repository.updateJob(job.id, {
    status: failureCount > 0 ? 'partial' : 'committed',
    successCount,
    failureCount,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  log.info(
    { job_id: job.id, succeeded: successCount, failed: failureCount },
    'imports.job_committed'
  )
  return { data: serializeImportJob(updated), error: null }
}

async function resolveOrCreateGoalForMilestone(
  tenantId: string,
  projectId: string,
  milestoneTitle: string
): Promise<string | null> {
  const existing = await prisma.goal.findFirst({
    where: { tenantId, projectId, name: milestoneTitle, deletedAt: null },
  })
  if (existing) return existing.id
  const cleanKey =
    milestoneTitle
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '-')
      .slice(0, 12) || 'MILESTONE'
  const id = generateId('goal')
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  try {
    const created = await prisma.goal.create({
      data: {
        id,
        tenantId,
        projectId,
        key: `${cleanKey}-${id.slice(-4).toUpperCase()}`,
        name: milestoneTitle,
        status: 'open',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
    return created.id
  } catch {
    return null
  }
}

type UnmatchedEntry = { value: string; count: number }
export type LinearUnmatched = {
  teams: UnmatchedEntry[]
  states: UnmatchedEntry[]
  people: UnmatchedEntry[]
}

function tally(values: Array<string | null | undefined>): UnmatchedEntry[] {
  const counts = new Map<string, number>()
  for (const value of values)
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].map(([value, count]) => ({ value, count }))
}

/** Counts, per distinct value, the rows whose Team, state or person has no match. */
export async function summarizeLinearUnmatched(
  organizationId: string,
  tenantId: string,
  rows: ImportRowInput[]
): Promise<LinearUnmatched> {
  const items = rows.flatMap((row) =>
    row.kind === 'work-item' && row.workItem.linear ? [row.workItem.linear] : []
  )
  const teams: UnmatchedEntry[] = []
  const teamIds = new Map<string, string | null>()
  for (const entry of tally(items.map((item) => item.teamKey))) {
    const team = await prisma.team.findFirst({
      where: { tenantId, key: entry.value, status: 'active' },
      select: { id: true },
    })
    teamIds.set(entry.value, team?.id ?? null)
    if (!team) teams.push(entry)
  }
  const stateMatches = new Map<string, boolean>()
  const unmatchedStates = new Map<string, number>()
  for (const item of items) {
    if (!item.stateName) continue
    const teamId = item.teamKey ? (teamIds.get(item.teamKey) ?? null) : null
    const cacheKey = `${teamId ?? ''}\u0000${item.stateName}`
    let matched = stateMatches.get(cacheKey)
    if (matched === undefined) {
      matched = Boolean(
        await resolveLinearWorkflowState(tenantId, item.stateName, teamId)
      )
      stateMatches.set(cacheKey, matched)
    }
    if (!matched)
      unmatchedStates.set(
        item.stateName,
        (unmatchedStates.get(item.stateName) ?? 0) + 1
      )
  }
  const states: UnmatchedEntry[] = [...unmatchedStates].map(
    ([value, count]) => ({ value, count })
  )
  const people: UnmatchedEntry[] = []
  for (const entry of tally(
    items.flatMap((item) => [item.assignee, item.creator])
  )) {
    if (!(await resolveVerifiedUserByEmail(organizationId, entry.value)))
      people.push(entry)
  }
  return { teams, states, people }
}

async function resolveOrCreateLinearCycle(
  organizationId: string,
  tenantId: string,
  projectId: string | null,
  linear: NonNullable<ImportWorkItem['linear']>
): Promise<{ id: string; error: null } | { id: null; error: ProjectsError }> {
  const name = linear.cycleName || `Cycle ${linear.cycleNumber}`
  const startsAt = linear.cycleStart
  const endsAt = linear.cycleEnd
  const existing = await prisma.cycle.findFirst({
    where: {
      tenantId,
      deletedAt: null,
      name,
      ...(startsAt ? { startsAt: toDbUnixSeconds(startsAt) } : {}),
    },
    select: { id: true },
  })
  if (existing) return { id: existing.id, error: null }
  if (!startsAt || !endsAt)
    return {
      id: null,
      error: getError('projects/invalid-request', {
        description: `Cycle '${name}' has no start and end date.`,
      }),
    }
  // Linear numbers cycles per team; Projects numbers them per workspace.
  const created = await workStructure.cycles.createCycle(organizationId, {
    name,
    startsAt,
    endsAt,
    ...(projectId ? { projectId } : {}),
  })
  if (created.error) return { id: null, error: created.error }
  return { id: created.data.id, error: null }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  )
}

function importedExternalState(status: string | null | undefined) {
  return status === 'done' || status === 'closed' ? 'closed' : 'open'
}

async function resolveAssignee(
  tenantId: string,
  item: ImportWorkItem
): Promise<string | null> {
  for (const candidate of item.unmappedAssignees ?? []) {
    // Resolve by GitHub account id only; a login is never an id.
    if (!candidate.githubUserId) continue
    const resolved = await resolveUserByGitHubId(
      tenantId,
      candidate.githubUserId
    )
    if (resolved) return resolved
  }
  return null
}

async function importMissingComments(
  tenantId: string,
  issueId: string,
  imported: ImportWorkItem['comments']
): Promise<void> {
  for (const comment of imported ?? []) {
    const known = await prisma.externalCommentLink.findFirst({
      where: { tenantId, githubCommentId: comment.githubCommentId },
    })
    if (known) continue
    const authorUserId = comment.authorGithubUserId
      ? await resolveUserByGitHubId(tenantId, comment.authorGithubUserId)
      : null
    const commentTime = comment.createdAt
      ? toDbUnixSeconds(comment.createdAt)
      : toDbUnixSeconds(nowUnixSeconds())
    await comments.createImportedCommentWithLink({
      tenantId,
      issueId,
      authorUserId,
      actorType: authorUserId ? 'user' : 'untrusted-external',
      body: comment.body,
      githubCommentId: comment.githubCommentId,
      bodyHash: createHash('sha256').update(comment.body, 'utf8').digest('hex'),
      createdAt: commentTime,
      commentId: generateId('comment'),
      linkId: generateId('externalComment'),
    })
  }
}

/** Re-import fills only what is blank locally; local edits always win. */
async function reimportExisting(
  tenantId: string,
  link: { id: string; workItemId: string },
  item: ImportWorkItem
): Promise<{ createdId: string; error: null }> {
  const existing = await issues.retrieveIssueForIntegration(
    tenantId,
    link.workItemId
  )
  if (existing) {
    const fill: Parameters<typeof issues.updateIssueForIntegration>[2] = {
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    }
    let changed = false
    if (
      !existing.description?.trim() &&
      item.description !== null &&
      item.description !== undefined &&
      item.description.trim() !== ''
    ) {
      fill.description = item.description
      fill.descriptionProvenance = 'untrusted-external'
      changed = true
    }
    if (!existing.assigneeUserId) {
      const assigneeUserId =
        item.assigneeUserId ?? (await resolveAssignee(tenantId, item))
      if (assigneeUserId) {
        fill.assigneeUserId = assigneeUserId
        changed = true
      }
    }
    if (changed)
      await issues.updateIssueForIntegration(tenantId, existing, fill)
    await importMissingComments(tenantId, existing.id, item.comments)
  }
  return { createdId: link.workItemId, error: null }
}

async function commitRow(
  organizationId: string,
  tenantId: string,
  jobProjectId: string | null,
  input: ImportRowInput,
  people: LinearPerson[] = []
): Promise<
  | {
      createdId: string
      error: null
      warnings?: string[]
      outcome?: 'created' | 'updated' | 'unchanged' | 'conflict'
    }
  | { createdId: null; error: ProjectsError }
> {
  const warnings: string[] =
    input.kind === 'work-item' ? [...(input.workItem.warnings ?? [])] : []
  if (input.kind === 'work-item') {
    const item = input.workItem

    let teamId: string | undefined
    if (item.linear?.teamKey) {
      const team = await prisma.team.findFirst({
        where: { tenantId, key: item.linear.teamKey, status: 'active' },
        select: { id: true },
      })
      if (!team)
        return {
          createdId: null,
          error: getError('projects/invalid-request', {
            description: `No active Team matches '${item.linear.teamKey}'.`,
          }),
        }
      teamId = team.id
    }

    // Idempotency guard: the unique key (tenantId, provider, externalId) on the
    // link. Re-import never overwrites local edits.
    if (item.githubIssueId) {
      const existingLink = await prisma.externalWorkItemLink.findFirst({
        where: { tenantId, externalId: item.githubIssueId, provider: 'github' },
      })
      if (existingLink) return reimportExisting(tenantId, existingLink, item)
    }
    if (item.linear && item.externalRef) {
      const existingLink = await prisma.externalWorkItemLink.findFirst({
        where: { tenantId, externalId: item.externalRef, provider: 'linear' },
      })
      if (existingLink) {
        const state = item.linear.stateName
          ? await resolveLinearWorkflowState(
              tenantId,
              item.linear.stateName,
              teamId
            )
          : null
        const outcome = await catchUpLinearIssue(
          tenantId,
          existingLink,
          item,
          state?.key ?? null
        )
        if (outcome === 'missing')
          return {
            createdId: null,
            error: getError('projects/issue-not-found'),
          }
        return { createdId: existingLink.workItemId, error: null, outcome }
      }
      const occupied = await issues.resolveIssue(tenantId, item.externalRef)
      if (occupied)
        return {
          createdId: null,
          error: getError('projects/invalid-request', {
            description: `Issue identifier '${item.externalRef}' is already in use.`,
          }),
        }
    }

    let targetProjectId =
      item.projectId ?? item.projectKey ?? jobProjectId ?? undefined
    let linearStatus: string | undefined
    let linearAssignee: string | undefined
    let linearCreator: string | undefined
    let linearCycleId: string | undefined
    if (item.linear) {
      const linear = item.linear
      if (!targetProjectId && linear.projectName) {
        const project = await prisma.project.findFirst({
          where: {
            tenantId,
            name: { equals: linear.projectName, mode: 'insensitive' },
          },
          select: { id: true },
        })
        if (!project)
          return {
            createdId: null,
            error: getError('projects/invalid-request', {
              description: `No Project matches '${linear.projectName}'.`,
            }),
          }
        targetProjectId = project.id
      }
      if (linear.stateName) {
        const state = await resolveLinearWorkflowState(
          tenantId,
          linear.stateName,
          teamId
        )
        if (state) linearStatus = state.key
        else
          return {
            createdId: null,
            error: getError('projects/invalid-request', {
              description: `No workflow state matches '${linear.stateName}'.`,
            }),
          }
      }
      for (const [role, value] of [
        ['assignee', linear.assignee],
        ['creator', linear.creator],
      ] as const) {
        if (!value) continue
        const sourceId =
          role === 'assignee' ? linear.assigneeId : linear.creatorId
        const mapped = people.find((person) => person.linearId === sourceId)
        // A reviewed mapping wins; without one the verified email is tried.
        const userId = mapped
          ? mapped.userId
          : await resolveVerifiedUserByEmail(organizationId, value)
        if (!userId)
          warnings.push(
            `Unmatched ${role} '${value}': no verified member has this email.`
          )
        else if (role === 'assignee') linearAssignee = userId
        else linearCreator = userId
      }
      if (linear.cycleName || linear.cycleNumber) {
        const cycle = await resolveOrCreateLinearCycle(
          organizationId,
          tenantId,
          targetProjectId ?? null,
          linear
        )
        if (cycle.error) return { createdId: null, error: cycle.error }
        linearCycleId = cycle.id
      }
    }
    let goalId = item.goalId
    if (!goalId && item.milestoneTitle && targetProjectId) {
      goalId = await resolveOrCreateGoalForMilestone(
        tenantId,
        targetProjectId,
        item.milestoneTitle
      )
    }
    if (!goalId && item.goalName && targetProjectId) {
      const goal = await workStructure.findOrCreateGoalByName(
        organizationId,
        targetProjectId,
        item.goalName
      )
      if (goal.error) return { createdId: null, error: goal.error }
      goalId = goal.data.id
    }

    const assigneeUserId =
      item.assigneeUserId ??
      linearAssignee ??
      (await resolveAssignee(tenantId, item))

    const externalState = importedExternalState(item.status)
    let result: Awaited<ReturnType<typeof issues.create>>
    try {
      result = await issues.create(
        organizationId,
        {
          projectId: targetProjectId,
          ...(teamId ? { teamId } : {}),
          title: item.title,
          ...(item.description !== null && item.description !== undefined
            ? { description: item.description }
            : {}),
          ...(linearStatus
            ? { status: linearStatus }
            : item.status
              ? { status: item.status }
              : {}),
          ...(linearCycleId ? { cycleId: linearCycleId } : {}),
          ...(item.priority ? { priority: item.priority } : {}),
          ...(item.typeKey ? { typeKey: item.typeKey } : {}),
          ...(assigneeUserId ? { assigneeUserId } : {}),
          ...(goalId ? { goalId } : {}),
          ...(item.estimate !== null && item.estimate !== undefined
            ? { estimate: item.estimate }
            : {}),
          ...(item.dueDate !== null && item.dueDate !== undefined
            ? { dueDate: item.dueDate }
            : {}),
          ...(item.labels && item.labels.length > 0
            ? { labelIds: item.labels }
            : {}),
        },
        item.githubIssueId || (item.linear && item.externalRef)
          ? {
              createSource: 'import' as const,
              descriptionProvenance: 'untrusted-external' as const,
              // The link is written in the Issue's transaction: a crash leaves
              // neither or both, and a concurrent import loses on the unique key.
              inCreateTransaction: async (tx, created) => {
                const timestamp = toDbUnixSeconds(nowUnixSeconds())
                if (item.linear && item.externalRef) {
                  // The issues service stamps creation with the import time and
                  // the importing actor; restore the Linear history here, in the
                  // same transaction.
                  const history = {
                    ...(item.linear.createdAt
                      ? { createdAt: toDbUnixSeconds(item.linear.createdAt) }
                      : {}),
                    ...(item.linear.startedAt
                      ? { startedAt: toDbUnixSeconds(item.linear.startedAt) }
                      : {}),
                    ...(item.linear.completedAt
                      ? {
                          completedAt: toDbUnixSeconds(item.linear.completedAt),
                        }
                      : {}),
                    ...(item.linear.canceledAt
                      ? { canceledAt: toDbUnixSeconds(item.linear.canceledAt) }
                      : {}),
                    ...(linearCreator
                      ? {
                          creatorUserId: linearCreator,
                          creatorActorType: 'user',
                          creatorActorId: linearCreator,
                        }
                      : {}),
                  }
                  if (Object.keys(history).length > 0)
                    await issues.restoreImportedHistory(
                      tx.transactionClient,
                      created.id,
                      history
                    )
                  await tx.transactionClient.issueIdentifierAlias.create({
                    data: {
                      id: generateId('issueIdentifierAlias'),
                      tenantId,
                      issueId: created.id,
                      identifier: item.externalRef,
                      createdAt: timestamp,
                    },
                  })
                  await tx.transactionClient.externalWorkItemLink.create({
                    data: {
                      id: generateId('externalWorkItem'),
                      tenantId,
                      workItemId: created.id,
                      provider: 'linear',
                      kind: 'issue',
                      externalId: item.externalRef,
                      url:
                        item.linear.sourceUrl ||
                        linearIdentifierOnlyUrl(item.externalRef),
                      titleSnapshot: item.title,
                      externalState,
                      origin: 'import',
                      availability: 'available',
                      syncDirection: 'off',
                      externalUpdatedAt: timestamp,
                      lastSyncedAt: timestamp,
                      createdAt: timestamp,
                      updatedAt: timestamp,
                    },
                  })
                  return
                }
                await tx.transactionClient.externalWorkItemLink.create({
                  data: {
                    id: generateId('externalWorkItem'),
                    tenantId,
                    workItemId: created.id,
                    provider: 'github',
                    kind: 'issue',
                    repositoryId: item.repositoryId ?? null,
                    externalId: item.githubIssueId as string,
                    externalNumber: item.githubIssueNumber ?? null,
                    url: item.githubIssueUrl ?? 'https://github.com',
                    titleSnapshot: item.title,
                    externalState,
                    origin: 'import',
                    availability: 'available',
                    syncDirection: 'off',
                    externalUpdatedAt: timestamp,
                    lastSyncedAt: timestamp,
                    createdAt: timestamp,
                    updatedAt: timestamp,
                  },
                })
              },
            }
          : { createSource: 'import' as const }
      )
    } catch (error) {
      if (item.linear && item.externalRef && isUniqueViolation(error)) {
        const winner = await prisma.externalWorkItemLink.findFirst({
          where: { tenantId, externalId: item.externalRef, provider: 'linear' },
        })
        if (winner) return { createdId: winner.workItemId, error: null }
        return {
          createdId: null,
          error: getError('projects/invalid-request', {
            description: `Issue identifier '${item.externalRef}' is already in use.`,
          }),
        }
      }
      // A concurrent import won the unique key and this transaction rolled back.
      if (item.githubIssueId && isUniqueViolation(error)) {
        const winner = await prisma.externalWorkItemLink.findFirst({
          where: {
            tenantId,
            externalId: item.githubIssueId,
            provider: 'github',
          },
        })
        if (winner) return reimportExisting(tenantId, winner, item)
      }
      throw error
    }
    if (result.error) return { createdId: null, error: result.error }

    await importMissingComments(tenantId, result.data.id, item.comments)

    return {
      createdId: result.data.id,
      error: null,
      outcome: 'created',
      ...(warnings.length > 0 ? { warnings } : {}),
    }
  }
  const entry = input.timeEntry
  let issueId: string | null = null
  if (entry.issueRef) {
    const issue = await issues.resolveIssue(tenantId, entry.issueRef)
    if (!issue)
      return {
        createdId: null,
        error: getError('projects/issue-not-found'),
      }
    issueId = issue.id
  }
  const projectId =
    entry.projectId ?? entry.projectKey ?? jobProjectId ?? undefined
  if (!projectId || entry.startedAt === null || entry.startedAt === undefined)
    return {
      createdId: null,
      error: getError('projects/invalid-request', {
        description: 'Time entry rows require a project and startedAt.',
      }),
    }
  const result = await time.createTimeEntry(organizationId, {
    userId: entry.userId,
    projectId,
    ...(issueId ? { issueId } : {}),
    startedAt: entry.startedAt,
    endedAt: entry.endedAt ?? entry.startedAt,
    ...(entry.durationMinutes !== null && entry.durationMinutes !== undefined
      ? { durationMinutes: entry.durationMinutes }
      : {}),
    ...(entry.billable !== null && entry.billable !== undefined
      ? { billable: entry.billable }
      : {}),
    ...(entry.note ? { note: entry.note } : {}),
  })
  if (result.error) return { createdId: null, error: result.error }
  return { createdId: result.data.id, error: null }
}
