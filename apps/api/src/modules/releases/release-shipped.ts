import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { visibleProjectIds } from '../initiatives/index.js'
import { toCsv } from '../reports/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './release-intelligence.repository.js'
import type { ShippedQuery } from './releases.schemas.js'

export type ShippedState =
  | { state: 'waiting' }
  | { state: 'staging' }
  | { state: 'shipped'; unit: string; version: string; at: number }

type EntryRelease = {
  version: string
  status: string
  releaseUnit: { tagPrefix: string }
  deployments: Array<{
    environment: string
    startedAt: bigint
    finishedAt: bigint | null
  }>
}

/**
 * Where an Issue's work is: `shipped` once any release carrying its change
 * entries has a succeeded production deployment (earliest wins), `staging`
 * when a released or candidate release has a succeeded staging deployment,
 * otherwise `waiting`.
 */
export function shippedStateOf(
  releases: ReadonlyArray<EntryRelease | null>
): ShippedState {
  let shipped: Extract<ShippedState, { state: 'shipped' }> | null = null
  let staging = false
  for (const release of releases) {
    if (!release) continue
    for (const deployment of release.deployments) {
      if (deployment.environment === 'production') {
        const at = Number(fromDbUnixSeconds(deployment.startedAt))
        if (!shipped || at < shipped.at)
          shipped = {
            state: 'shipped',
            unit: release.releaseUnit.tagPrefix,
            version: release.version,
            at,
          }
      } else if (
        deployment.environment === 'staging' &&
        (release.status === 'released' || release.status === 'candidate')
      )
        staging = true
    }
  }
  return shipped ?? (staging ? { state: 'staging' } : { state: 'waiting' })
}

/** Shipped state for each Issue; Issues with no change entry are `waiting`. */
export async function shippedStateForIssues(
  tenantId: string,
  issueIds: readonly string[]
): Promise<Map<string, ShippedState>> {
  const entries = await repository.listEntriesForIssues(tenantId, [...issueIds])
  const byIssue = new Map<string, Array<EntryRelease | null>>()
  for (const entry of entries) {
    if (!entry.issueId) continue
    const list = byIssue.get(entry.issueId) ?? []
    list.push(entry.release as EntryRelease | null)
    byIssue.set(entry.issueId, list)
  }
  return new Map(
    issueIds.map((id) => [id, shippedStateOf(byIssue.get(id) ?? [])])
  )
}

export type ShippedRelease = {
  releaseId: string
  unit: string
  version: string
  edition: string
  shippedAt: number
  entries: Array<{ category: string; summary: string; breaking: boolean }>
  /** Approved public headline; null until the public notes are approved. */
  highlight: string | null
}

export type ShippedProject = {
  projectId: string
  projectName: string
  releases: ShippedRelease[]
}

/** The approved public headline of a Release's notes, if there is one. */
export function approvedHighlight(notes: unknown): string | null {
  const view = (notes as { public?: unknown } | null)?.public as
    | { state?: unknown; headline?: unknown }
    | undefined
  return view?.state === 'approved' && typeof view.headline === 'string'
    ? view.headline
    : null
}

/**
 * Releases whose first succeeded production Deployment started in
 * [from, to) (unix seconds), grouped by Project.
 */
export async function shippedReport(
  organizationId: string,
  query: Pick<ShippedQuery, 'from' | 'to' | 'edition' | 'projectIds'>,
  scope?: import('../software/project-access.js').AccessibleProjectScope | null
): Promise<ServiceResult<{ projects: ShippedProject[] }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const deployments = await repository.listProductionDeployments(tenant.id, {
    edition: query.edition,
    projectIds: query.projectIds,
  })
  const first = new Map<string, (typeof deployments)[number]>()
  for (const deployment of deployments)
    if (!first.has(deployment.releaseId)) first.set(deployment.releaseId, deployment)
  const inWindow = [...first.values()].filter((deployment) => {
    const at = Number(fromDbUnixSeconds(deployment.startedAt))
    return at >= query.from && at < query.to
  })
  const releases = await repository.listReleasesWithUnits(
    tenant.id,
    inWindow.map((deployment) => deployment.releaseId)
  )
  const visible = new Set(
    await visibleProjectIds(
      tenant.id,
      [...new Set(releases.map((release) => release.projectId))],
      scope
    )
  )
  const byRelease = new Map(releases.map((release) => [release.id, release]))
  const grouped = new Map<string, ShippedProject>()
  for (const deployment of inWindow) {
    const release = byRelease.get(deployment.releaseId)
    if (!release || !visible.has(release.projectId)) continue
    const project = grouped.get(release.projectId) ?? {
      projectId: release.projectId,
      projectName: release.project.name,
      releases: [],
    }
    project.releases.push({
      releaseId: release.id,
      unit: release.releaseUnit.tagPrefix,
      version: release.version,
      edition: deployment.edition,
      shippedAt: Number(fromDbUnixSeconds(deployment.startedAt)),
      entries: release.changeEntries.map((entry) => ({
        category: entry.category,
        summary: entry.summary,
        breaking: entry.breaking,
      })),
      highlight: approvedHighlight(release.notes),
    })
    grouped.set(release.projectId, project)
  }
  return {
    data: {
      projects: [...grouped.values()].sort((a, b) =>
        a.projectName.localeCompare(b.projectName)
      ),
    },
    error: null,
  }
}

export function shippedToCsv(projects: readonly ShippedProject[]): string {
  const rows: Array<Array<string | number | null>> = []
  for (const project of projects)
    for (const release of project.releases)
      for (const entry of release.entries.length
        ? release.entries
        : [{ category: '', summary: '', breaking: false }])
        rows.push([
          project.projectName,
          release.unit,
          release.version,
          release.edition,
          release.shippedAt,
          entry.category,
          entry.summary,
          entry.breaking ? 'yes' : 'no',
          release.highlight,
        ])
  return toCsv(
    [
      'project',
      'unit',
      'version',
      'edition',
      'shippedAt',
      'category',
      'summary',
      'breaking',
      'highlight',
    ],
    rows
  )
}

export function shippedToMarkdown(projects: readonly ShippedProject[]): string {
  const lines: string[] = []
  for (const project of projects) {
    lines.push(`## ${project.projectName}`, '')
    for (const release of project.releases) {
      lines.push(`### ${release.unit} ${release.version}`)
      if (release.highlight) lines.push('', release.highlight)
      lines.push('')
      for (const entry of release.entries)
        lines.push(`- ${entry.category}: ${entry.summary}`)
      lines.push('')
    }
  }
  return lines.join('\n')
}
