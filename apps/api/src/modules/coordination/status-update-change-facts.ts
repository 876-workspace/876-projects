import type { UpdateChangeFacts } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import type { Tx } from './coordination.repository.js'
import type { CoordinationSubject } from './coordination.subject.js'

const LIMIT = 15
const READ_LIMIT = 80
const PROJECT_EVENTS = ['project.dates_changed', 'project.lead_changed']
const INITIATIVE_EVENTS = [
  'initiative.dates_changed',
  'initiative.owner_changed',
  'initiative.lead_team_changed',
  'initiative.project_attached',
  'initiative.project_detached',
]
type Previous = { id: string; publishedAt: bigint | null; progress: unknown }
type Progress = { schemaVersion: number; [key: string]: unknown }

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function date(value: unknown): string | null | undefined {
  if (value === null) return null
  return typeof value === 'string' &&
    /^\d{1,12}$/.test(value) &&
    Number(value) <= 253402300799
    ? value
    : undefined
}

function currentScopeSize(progress: unknown): number | null {
  const total = record(record(progress)?.work)?.total
  return typeof total === 'number' && Number.isSafeInteger(total) && total >= 0
    ? total
    : null
}

/** Record and move work across same-second publications without printing
 * any private linked record metadata. Only the public projection is serialized. */
export async function captureUpdateChanges(
  client: Tx | typeof prisma,
  tenantId: string,
  subject: CoordinationSubject,
  previous: Previous | null,
  asOf: bigint,
  progress: Progress | null
) {
  const lower = previous?.publishedAt
  const cursor = record(record(previous?.progress)?._changeCursor)
  const hadExactBoundary =
    lower != null && cursor?.at === Number(lower) && Array.isArray(cursor?.ids)
  const seen = new Set(hadExactBoundary ? (cursor!.ids as unknown[]) : [])
  const dateFilter =
    lower == null
      ? { equals: asOf }
      : hadExactBoundary
        ? { gte: lower, lte: asOf }
        : { gt: lower, lte: asOf }
  const records = await client.activityEvent.findMany({
    where: {
      tenantId,
      entityType: subject.type,
      entityId: subject.id,
      eventType: {
        in: subject.type === 'project' ? PROJECT_EVENTS : INITIATIVE_EVENTS,
      },
      createdAt: dateFilter,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: READ_LIMIT + 1,
    select: { id: true, eventType: true, metadata: true, createdAt: true },
  })
  const goals =
    subject.type === 'project'
      ? await client.goalEvent.findMany({
          where: {
            tenantId,
            goal: { projectId: subject.id, deletedAt: null },
            type: 'status-changed',
            createdAt: dateFilter,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: READ_LIMIT + 1,
          select: { id: true, fromValue: true, toValue: true, createdAt: true },
        })
      : []
  const scopedProjectIds = records.flatMap((row) => {
    const id = record(row.metadata)?.projectId
    return typeof id === 'string' &&
      (row.eventType === 'initiative.project_attached' ||
        row.eventType === 'initiative.project_detached')
      ? [id]
      : []
  })
  const organizationVisibleIds = new Set(
    scopedProjectIds.length === 0
      ? []
      : (
          await client.project.findMany({
            where: {
              tenantId,
              id: { in: scopedProjectIds },
              visibility: 'organization',
              archivedAt: null,
            },
            select: { id: true },
          })
        ).map((project) => project.id)
  )
  const uri =
    subject.type === 'project'
      ? `/projects/${encodeURIComponent(subject.id)}/activity`
      : `/initiatives/${encodeURIComponent(subject.id)}#activity`

  const included = (id: string, occurredAt: bigint) =>
    lower != null && (occurredAt !== lower || !seen.has(id))
  const facts: Array<UpdateChangeFacts['facts'][number] & { id: string }> = []
  let malformed = false
  for (const row of records) {
    if (!included(row.id, row.createdAt)) continue
    const metadata = record(row.metadata)
    const item = { id: row.id, at: Number(row.createdAt), href: uri }
    if (row.eventType.endsWith('.dates_changed')) {
      if (metadata?.field !== 'targetDate') continue
      const before = date(metadata.from)
      const after = date(metadata.to)
      if (before === undefined || after === undefined) malformed = true
      else if (before !== after)
        facts.push({ ...item, kind: 'target-date', before, after })
    } else if (
      row.eventType === 'project.lead_changed' ||
      row.eventType === 'initiative.lead_team_changed'
    ) {
      facts.push({ ...item, kind: 'lead', before: null, after: null })
    } else if (row.eventType === 'initiative.owner_changed') {
      facts.push({ ...item, kind: 'owner', before: null, after: null })
    } else if (
      typeof metadata?.projectId === 'string' &&
      organizationVisibleIds.has(metadata.projectId)
    ) {
      facts.push({
        ...item,
        kind:
          row.eventType === 'initiative.project_attached'
            ? 'project-added'
            : 'project-removed',
        before: null,
        after: null,
      })
    }
  }
  for (const row of goals) {
    if (!included(row.id, row.createdAt) || row.fromValue === row.toValue)
      continue
    const safeStatus = (status: string | null) =>
      status &&
      /^(open|active|draft|completed|done|canceled|cancelled|paused)$/.test(
        status
      )
        ? status
        : null
    facts.push({
      id: row.id,
      at: Number(row.createdAt),
      href: uri,
      kind: 'milestone',
      before: safeStatus(row.fromValue),
      after: safeStatus(row.toValue),
    })
  }
  if (lower != null && subject.type === 'project') {
    const from = currentScopeSize(previous?.progress)
    const to = currentScopeSize(progress)
    if (from !== null && to !== null && from !== to)
      facts.push({
        id: 'scope',
        at: Number(asOf),
        href: uri,
        kind: 'issue-scope',
        before: String(from),
        after: String(to),
      })
  }

  facts.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  const truncated =
    records.length > READ_LIMIT ||
    goals.length > READ_LIMIT ||
    facts.length > LIMIT
  const changes: UpdateChangeFacts = {
    previousUpdateId: previous?.id ?? null,
    previousPublishedAt: lower == null ? null : Number(lower),
    asOf: Number(asOf),
    baseline: lower == null,
    incomplete:
      truncated ||
      malformed ||
      (lower != null && (!hadExactBoundary || cursor?.truncated === true)),
    facts: facts.slice(0, LIMIT).map(({ id: _, ...item }) => item),
  }
  return {
    changes,
    cursor: {
      at: Number(asOf),
      ids: [...records, ...goals]
        .filter((row) => row.createdAt === asOf)
        .map((row) => row.id),
      truncated: records.length > READ_LIMIT || goals.length > READ_LIMIT,
    },
  }
}
