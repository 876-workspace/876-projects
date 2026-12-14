import { Feed } from 'feed'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import { canSharePublicly } from '../tenants/public-sharing.service.js'
import * as tenants from '../tenants/index.js'
import * as units from './release-units.repository.js'
import { compareReleaseVersions } from './release-versions.js'
import * as releases from './releases.repository.js'
import {
  extractApprovedPublicNotes,
  type PublicChangelogEntry,
  type PublicChangelogPayload,
  type WhatsNewItem,
} from './releases.serializers.js'

export type ChangelogFormat = 'json' | 'rss' | 'atom' | 'json-feed'

export type WhatsNewResult = {
  unitId: string
  unitKey: string
  projectName: string
  items: WhatsNewItem[]
  hasMore: boolean
}

const DEFAULT_PUBLIC_LIMIT = 50

function notFound(unit: string) {
  return getError('projects/release-unit-not-found', { params: { unit } })
}

async function buildApprovedEntries(
  tenantId: string,
  releaseUnitId: string,
  limit: number
): Promise<{ entries: Array<WhatsNewItem>; hasMore: boolean }> {
  const rows = await releases.listWhatsNewReleases(tenantId, releaseUnitId)
  const approved: WhatsNewItem[] = []

  for (const row of rows) {
    const publicNotes = extractApprovedPublicNotes(row.notes)
    if (!publicNotes) continue
    const date = fromDbUnixSeconds(
      row.releasedAt ??
        row.releaseDate ??
        row.deployments[0]?.startedAt ??
        row.createdAt
    )
    approved.push({
      id: row.id,
      version: row.version,
      date,
      headline: publicNotes.headline || row.name,
      body: publicNotes.body,
    })
  }

  approved.sort(
    (a, b) =>
      b.date - a.date || compareReleaseVersions(b.version, a.version)
  )

  return {
    entries: approved.slice(0, limit),
    hasMore: approved.length > limit,
  }
}

/**
 * Released Releases of one unit with approved public notes and a succeeded
 * production Deployment, ordered newest first.
 */
export async function whatsNew(
  organizationId: string,
  projectId: string,
  unitRef: string,
  options: { limit?: number } = {}
): Promise<ServiceResult<WhatsNewResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const unit = await units.retrieveUnit(tenant.id, project.id, unitRef)
  if (!unit) return { data: null, error: notFound(unitRef) }

  const limit = Math.min(Math.max(options.limit ?? 20, 1), 100)
  const { entries, hasMore } = await buildApprovedEntries(
    tenant.id,
    unit.id,
    limit
  )

  return {
    data: {
      unitId: unit.id,
      unitKey: unit.tagPrefix,
      projectName: project.name,
      items: entries,
      hasMore,
    },
    error: null,
  }
}

/**
 * Unauthenticated opt-in changelog payload for a single ReleaseUnit.
 * Returns 404 when the organization slug is unknown, the unit is missing,
 * or `ReleaseUnit.publicChangelog` is false.
 */
export async function getPublicChangelog(
  organizationSlug: string,
  unitKey: string,
  options: { limit?: number } = {}
): Promise<ServiceResult<PublicChangelogPayload>> {
  const tenant = await tenants.resolveTenantBySlug(organizationSlug)
  if (!tenant) return { data: null, error: notFound(unitKey) }

  const unit = await units.retrievePublicUnitByKey(tenant.id, unitKey)
  if (!unit || !(await canSharePublicly(tenant.id, unit.projectId)))
    return { data: null, error: notFound(unitKey) }

  const limit = Math.min(Math.max(options.limit ?? DEFAULT_PUBLIC_LIMIT, 1), 100)
  const { entries } = await buildApprovedEntries(tenant.id, unit.id, limit)

  const publicItems: PublicChangelogEntry[] = entries.map(
    ({ version, date, headline, body }) => ({
      version,
      date,
      headline,
      body,
    })
  )

  return {
    data: {
      object: 'projects.public_changelog',
      organizationSlug,
      unitKey: unit.tagPrefix,
      projectName: unit.project.name,
      items: publicItems,
    },
    error: null,
  }
}

/** Parses an optional `.rss`, `.atom`, or `.json` feed extension from `:unitKey`. */
export function parseChangelogTarget(rawUnitKey: string): {
  unitKey: string
  format: ChangelogFormat
} {
  if (rawUnitKey.endsWith('.rss') && rawUnitKey.length > 4) {
    return { unitKey: rawUnitKey.slice(0, -4), format: 'rss' }
  }
  if (rawUnitKey.endsWith('.atom') && rawUnitKey.length > 5) {
    return { unitKey: rawUnitKey.slice(0, -5), format: 'atom' }
  }
  if (rawUnitKey.endsWith('.json') && rawUnitKey.length > 5) {
    return { unitKey: rawUnitKey.slice(0, -5), format: 'json-feed' }
  }
  return { unitKey: rawUnitKey, format: 'json' }
}

/** Renders an RSS 2.0, Atom 1.0, or JSON Feed 1.0 document via `feed`. */
export function formatPublicChangelogFeed(
  changelog: PublicChangelogPayload,
  format: Exclude<ChangelogFormat, 'json'>,
  origin: string
): { contentType: string; body: string } {
  const normalizedOrigin = origin.replace(/\/+$/, '')
  const pageUrl = `${normalizedOrigin}/changelog/${encodeURIComponent(
    changelog.organizationSlug
  )}/${encodeURIComponent(changelog.unitKey)}`
  const feedBaseUrl = `${normalizedOrigin}/public/changelog/${encodeURIComponent(
    changelog.organizationSlug
  )}/${encodeURIComponent(changelog.unitKey)}`

  const latestDate = changelog.items[0]
    ? new Date(changelog.items[0].date * 1000)
    : new Date(0)

  const feed = new Feed({
    id: pageUrl,
    title: `${changelog.projectName} changelog`,
    description: `${changelog.projectName} (${changelog.unitKey}) changelog`,
    link: pageUrl,
    updated: latestDate,
    copyright: '',
    feedLinks: {
      rss: `${feedBaseUrl}.rss`,
      atom: `${feedBaseUrl}.atom`,
      json: `${feedBaseUrl}.json`,
    },
  })

  for (const item of changelog.items) {
    const itemUrl = `${pageUrl}#${encodeURIComponent(item.version)}`
    const title = item.headline
      ? `${item.version} — ${item.headline}`
      : item.version
    feed.addItem({
      id: itemUrl,
      title,
      link: itemUrl,
      date: new Date(item.date * 1000),
      description: item.headline || item.version,
      content: item.body,
    })
  }

  if (format === 'rss') {
    return {
      contentType: 'application/rss+xml; charset=utf-8',
      body: feed.rss2(),
    }
  }
  if (format === 'atom') {
    return {
      contentType: 'application/atom+xml; charset=utf-8',
      body: feed.atom1(),
    }
  }
  return {
    contentType: 'application/feed+json; charset=utf-8',
    body: feed.json1(),
  }
}
