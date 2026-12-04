import type { z } from 'zod'
import { deliveryReportQuery, toDeliveryReport } from '@876/projects/reports'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import { getCurrentSession } from './agent-session-tools.js'
import type { Config } from './config.js'
import {
  formatChangeEntry,
  formatDeployment,
  formatRelease,
  formatReleaseCompare,
  formatReleaseDetail,
  formatReleaseImpact,
  formatReleaseNotesContext,
  formatReleaseNotesUpdate,
  formatReleaseUnitList,
  formatReleaseUnitStatus,
  formatRollbackResult,
  formatShippedReport,
  formatDeliveryReport,
  toolError,
  toolSuccess,
  type ToolResult,
} from './format.js'
import {
  changeEntryCreateSchema,
  deploymentRecordSchema,
  deploymentRollbackSchema,
  releaseCompareInputSchema,
  releaseGetSchema,
  releaseImpactInputSchema,
  releaseNotesContextInputSchema,
  releaseNotesUpdateInputSchema,
  releasePrepareSchema,
  releaseStatusInputSchema,
  releaseUnitsListSchema,
  releaseUpdateSchema,
  reportDeliveryInputSchema,
  reportShippedInputSchema,
} from './schemas.js'

function parseInput<T extends z.ZodTypeAny>(
  schema: T,
  args: unknown
): { data: z.infer<T>; error: null } | { data: null; error: ToolResult } {
  const parsed = schema.safeParse(args ?? {})
  if (!parsed.success) {
    return {
      data: null,
      error: toolError({
        code: 'validation/invalid-arguments',
        message: parsed.error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join(', '),
      }),
    }
  }
  return { data: parsed.data, error: null }
}

/**
 * Resolves the owning project ID for release-scoped operations (`release.get`,
 * `release.update`, `deployment.create`) when the caller omits `projectId`.
 */
async function resolveReleaseProjectId(
  client: ProjectsOperatorClient,
  config: Config,
  releaseId: string,
  explicitProjectId?: string
): Promise<
  { projectId: string; error: null } | { projectId: null; error: ToolResult }
> {
  const candidate = explicitProjectId ?? process.env.PROJECTS_PROJECT_ID?.trim()
  if (candidate) return { projectId: candidate, error: null }

  const list = await client.projects.list(config.organizationId, { limit: 100 })
  if (list.error !== null)
    return { projectId: null, error: toolError(list.error) }

  for (const project of list.data.data) {
    const res = await client.releases.retrieve(
      config.organizationId,
      project.id,
      releaseId
    )
    if (res.error === null) return { projectId: project.id, error: null }
  }

  return {
    projectId: null,
    error: toolError({
      code: 'projects/release-not-found',
      message: `Release ${releaseId} could not be found in this workspace. Pass projectId explicitly or verify the release ID.`,
    }),
  }
}

export async function handleReleaseUnitsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseUnitsListSchema, args)
  if (parsed.error) return parsed.error
  const res = await client.releaseUnits.list(
    config.organizationId,
    parsed.data.projectId
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatReleaseUnitList(res.data), res.data)
}

export async function handleReleaseStatus(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseStatusInputSchema, args)
  if (parsed.error) return parsed.error
  const res = await client.releaseUnits.status(
    config.organizationId,
    parsed.data.projectId,
    parsed.data.unit
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatReleaseUnitStatus(res.data), res.data)
}

function inferredPre(
  channel?: 'alpha' | 'beta' | 'stable',
  version?: string
): 'alpha' | 'beta' | undefined {
  if (channel === 'alpha' || channel === 'beta') return channel
  if (version?.includes('-alpha.')) return 'alpha'
  if (version?.includes('-beta.')) return 'beta'
  return undefined
}

export async function handleReleasePrepare(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releasePrepareSchema, args)
  if (parsed.error) return parsed.error
  const pre = inferredPre(parsed.data.channel, parsed.data.version)
  const prepared = await client.releases.prepare(
    config.organizationId,
    parsed.data.projectId,
    parsed.data.unit,
    pre ? { pre } : {}
  )
  if (prepared.error !== null) return toolError(prepared.error)

  let release = prepared.data
  const needsUpdate =
    (parsed.data.version && parsed.data.version !== release.version) ||
    (parsed.data.channel && parsed.data.channel !== release.channel)

  if (needsUpdate) {
    const updated = await client.releases.update(
      config.organizationId,
      parsed.data.projectId,
      release.id,
      {
        expectedRevision: release.revision,
        ...(parsed.data.version ? { version: parsed.data.version } : {}),
        ...(parsed.data.channel ? { channel: parsed.data.channel } : {}),
      }
    )
    if (updated.error !== null) {
      await client.releases
        .remove(
          config.organizationId,
          parsed.data.projectId,
          release.id,
          release.revision
        )
        .catch(() => undefined)
      return toolError(updated.error)
    }
    release = updated.data
  }

  return toolSuccess(formatRelease(release), release)
}

export async function handleReleaseGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseGetSchema, args)
  if (parsed.error) return parsed.error
  const resolved = await resolveReleaseProjectId(
    client,
    config,
    parsed.data.releaseId,
    parsed.data.projectId
  )
  if (resolved.error) return resolved.error

  const res = await client.releases.retrieve(
    config.organizationId,
    resolved.projectId,
    parsed.data.releaseId
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatReleaseDetail(res.data), res.data)
}

export async function handleReleaseUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseUpdateSchema, args)
  if (parsed.error) return parsed.error
  const resolved = await resolveReleaseProjectId(
    client,
    config,
    parsed.data.releaseId,
    parsed.data.projectId
  )
  if (resolved.error) return resolved.error

  const { releaseId, projectId: _ignored, ...updateInput } = parsed.data
  const res = await client.releases.update(
    config.organizationId,
    resolved.projectId,
    releaseId,
    updateInput
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatRelease(res.data), res.data)
}

export async function handleDeploymentRecord(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(deploymentRecordSchema, args)
  if (parsed.error) return parsed.error
  const resolved = await resolveReleaseProjectId(
    client,
    config,
    parsed.data.releaseId,
    parsed.data.projectId
  )
  if (resolved.error) return resolved.error

  const { releaseId, projectId: _ignored, ...deployInput } = parsed.data
  const res = await client.deployments.record(
    config.organizationId,
    resolved.projectId,
    releaseId,
    deployInput
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatDeployment(res.data), res.data)
}

export async function handleChangeEntryCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(changeEntryCreateSchema, args)
  if (parsed.error) return parsed.error
  const executionId =
    parsed.data.executionId ??
    config.principal?.grant.executionId ??
    getCurrentSession() ??
    undefined
  const res = await client.changeEntries.create(
    config.organizationId,
    parsed.data.projectId,
    parsed.data.unit,
    {
      summary: parsed.data.summary,
      bump: parsed.data.bump,
      category: parsed.data.category,
      ...(parsed.data.userVisible !== undefined
        ? { userVisible: parsed.data.userVisible }
        : {}),
      ...(parsed.data.breaking !== undefined
        ? { breaking: parsed.data.breaking }
        : {}),
      ...(parsed.data.migration ? { migration: parsed.data.migration } : {}),
      ...(parsed.data.issueId ? { issueId: parsed.data.issueId } : {}),
      ...(executionId ? { executionId } : {}),
      ...(parsed.data.pullRequestUrl
        ? { pullRequestUrl: parsed.data.pullRequestUrl }
        : {}),
    }
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatChangeEntry(res.data), res.data)
}

export async function handleDeploymentRollback(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(deploymentRollbackSchema, args)
  if (parsed.error) return parsed.error
  const res = await client.releaseUnits.rollback(
    config.organizationId,
    parsed.data.projectId,
    parsed.data.unit,
    {
      environment: parsed.data.environment,
      reason: parsed.data.reason,
      ...(parsed.data.toVersion ? { toVersion: parsed.data.toVersion } : {}),
      ...(parsed.data.withdraw !== undefined
        ? { withdraw: parsed.data.withdraw }
        : {}),
    }
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatRollbackResult(res.data), res.data)
}

export async function handleReleaseImpact(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseImpactInputSchema, args)
  if (parsed.error) return parsed.error
  if (parsed.data.createGoal) {
    const goalRes = await client.releaseUnits.createImpactGoal(
      config.organizationId,
      parsed.data.projectId,
      parsed.data.unit
    )
    if (goalRes.error !== null) return toolError(goalRes.error)
    return toolSuccess(formatReleaseImpact(goalRes.data), goalRes.data)
  }
  const impactRes = await client.releaseUnits.impact(
    config.organizationId,
    parsed.data.projectId,
    parsed.data.unit
  )
  if (impactRes.error !== null) return toolError(impactRes.error)
  return toolSuccess(formatReleaseImpact(impactRes.data), impactRes.data)
}

export async function handleReleaseCompare(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseCompareInputSchema, args)
  if (parsed.error) return parsed.error
  const res = await client.releaseUnits.compare(
    config.organizationId,
    parsed.data.projectId,
    parsed.data.unit,
    { from: parsed.data.from, to: parsed.data.to }
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatReleaseCompare(res.data), res.data)
}

export async function handleReportShipped(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(reportShippedInputSchema, args)
  if (parsed.error) return parsed.error
  const res = await client.deployments.shipped(config.organizationId, {
    from: parsed.data.from,
    to: parsed.data.to,
    ...(parsed.data.projectIds?.length
      ? { projectIds: parsed.data.projectIds }
      : {}),
    ...(parsed.data.edition === 'community' || parsed.data.edition === 'cloud'
      ? { edition: parsed.data.edition }
      : {}),
  })
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatShippedReport(res.data), res.data)
}

export async function handleReleaseNotesContext(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseNotesContextInputSchema, args)
  if (parsed.error) return parsed.error
  const project = await resolveReleaseProjectId(
    client,
    config,
    parsed.data.releaseId,
    parsed.data.projectId
  )
  if (project.error) return project.error
  const res = await client.releases.notesContext(
    config.organizationId,
    project.projectId,
    parsed.data.releaseId,
    {
      ...(parsed.data.views ? { views: parsed.data.views } : {}),
      ...(parsed.data.groupBy ? { groupBy: parsed.data.groupBy } : {}),
    }
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatReleaseNotesContext(res.data), res.data)
}

export async function handleReleaseNotesUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(releaseNotesUpdateInputSchema, args)
  if (parsed.error) return parsed.error
  const project = await resolveReleaseProjectId(
    client,
    config,
    parsed.data.releaseId,
    parsed.data.projectId
  )
  if (project.error) return project.error
  const res = await client.releases.updateNotes(
    config.organizationId,
    project.projectId,
    parsed.data.releaseId,
    {
      expectedRevision: parsed.data.expectedRevision,
      notes: parsed.data.notes,
      ...(parsed.data.genericStoreText !== undefined
        ? { genericStoreText: parsed.data.genericStoreText }
        : {}),
    }
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(formatReleaseNotesUpdate(res.data), res.data)
}

export async function handleReportDelivery(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = parseInput(reportDeliveryInputSchema, args)
  if (parsed.error) return parsed.error
  const period = { from: parsed.data.from, to: parsed.data.to }
  const res = await client.reports.runAll(
    config.organizationId,
    deliveryReportQuery(period, parsed.data.projectId, parsed.data.unit)
  )
  if (res.error !== null) return toolError(res.error)
  const report = toDeliveryReport(res.data, period)
  return toolSuccess(formatDeliveryReport(report), report)
}
