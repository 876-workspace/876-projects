import {
  docsPageReadRecordSchema,
  docsPageReadsSummarySchema,
  type DocsPageReadRecord,
  type DocsPageReadsSummary,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  isPerson,
  requirePerson,
  resolveProjectScope,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import * as pages from './docs.repository.js'

const DEFAULT_READ_WINDOW_DAYS = 60
const MAX_READ_WINDOW_DAYS = 400
const MAX_PAGES_SUMMARY = 100
const MAX_PAGES_SCANNED = 500
const MAX_READ_ROWS = 10_000
const SECONDS_PER_DAY = 86_400

function utcDayOf(unixSeconds: number): number {
  return Math.floor(unixSeconds / SECONDS_PER_DAY)
}

/**
 * Records one human read of a Docs page for the current UTC day.
 * Only signed-in people count as readers; private projects stay hidden (`404`).
 */
export async function recordPageRead(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  pageRef: string
): Promise<ServiceResult<DocsPageReadRecord>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'read'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const personError = requirePerson(actor)
  if (personError || !isPerson(actor))
    return {
      data: null,
      error: personError ?? getError('projects/knowledge-person-required'),
    }
  const pageMatch = await pages.resolvePageRef(
    scope.tenantId,
    scope.projectId,
    pageRef
  )
  const page = pageMatch?.page
  if (
    !page ||
    page.visibility !== 'internal' ||
    page.lifecycle === 'archived' ||
    page.archivedAt !== null
  )
    return { data: null, error: getError('projects/docs-page-not-found') }

  const now = nowUnixSeconds()
  const day = utcDayOf(now)
  const row = await prisma.docsPageRead.upsert({
    where: {
      pageId_userId_day: {
        pageId: page.id,
        userId: actor.userId,
        day,
      },
    },
    update: { count: { increment: 1 } },
    create: {
      id: generateId('docsPageRead'),
      tenantId: scope.tenantId,
      pageId: page.id,
      userId: actor.userId,
      day,
      count: 1,
      createdAt: toDbUnixSeconds(now),
    },
  })
  return {
    data: docsPageReadRecordSchema.parse({
      object: 'projects.docs-page-read',
      id: row.id,
      pageId: row.pageId,
      day: row.day,
      count: row.count,
    }),
    error: null,
  }
}

/**
 * Summarizes Docs page reads across the given UTC-day window (default 60 days,
 * max 400 days) so unread page kinds can be identified and retired.
 */
export async function getPageReadsSummary(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  query: { days?: number; pageRef?: string } = {}
): Promise<ServiceResult<DocsPageReadsSummary>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'read'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope

  let filterPageId: string | null = null
  if (query.pageRef) {
    const pageMatch = await pages.resolvePageRef(
      scope.tenantId,
      scope.projectId,
      query.pageRef
    )
    const page = pageMatch?.page
    if (
      !page ||
      page.visibility !== 'internal' ||
      page.lifecycle === 'archived' ||
      page.archivedAt !== null
    )
      return { data: null, error: getError('projects/docs-page-not-found') }
    filterPageId = page.id
  }

  const days = Math.min(
    Math.max(query.days ?? DEFAULT_READ_WINDOW_DAYS, 1),
    MAX_READ_WINDOW_DAYS
  )
  const untilDay = utcDayOf(nowUnixSeconds())
  const sinceDay = Math.max(0, untilDay - days + 1)

  const pageRows = await prisma.docsPage.findMany({
    where: {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      visibility: 'internal',
      lifecycle: { not: 'archived' },
      archivedAt: null,
      ...(filterPageId ? { id: filterPageId } : {}),
    },
    select: {
      id: true,
      key: true,
      unitKey: true,
      unitKind: true,
      title: true,
    },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: MAX_PAGES_SCANNED,
  })

  const pageIds = pageRows.map((row) => row.id)
  const readRows =
    pageIds.length > 0
      ? await prisma.docsPageRead.findMany({
          where: {
            tenantId: scope.tenantId,
            pageId: { in: pageIds },
            day: { gte: sinceDay, lte: untilDay },
          },
          select: {
            pageId: true,
            userId: true,
            day: true,
            count: true,
          },
          take: MAX_READ_ROWS,
        })
      : []

  const pageMeta = new Map(pageRows.map((row) => [row.id, row]))
  const pageStats = new Map<
    string,
    { totalReads: number; readers: Set<string>; lastReadDay: number | null }
  >()
  const kindStats = new Map<
    string,
    {
      pageCount: number
      totalReads: number
      readers: Set<string>
      lastReadDay: number | null
    }
  >()
  const allReaders = new Set<string>()
  let totalReads = 0

  for (const page of pageRows) {
    pageStats.set(page.id, {
      totalReads: 0,
      readers: new Set<string>(),
      lastReadDay: null,
    })
    const kind = page.unitKind ?? 'untyped'
    const bucket = kindStats.get(kind) ?? {
      pageCount: 0,
      totalReads: 0,
      readers: new Set<string>(),
      lastReadDay: null,
    }
    bucket.pageCount += 1
    kindStats.set(kind, bucket)
  }

  for (const row of readRows) {
    const meta = pageMeta.get(row.pageId)
    if (!meta) continue
    totalReads += row.count
    allReaders.add(row.userId)
    const p = pageStats.get(row.pageId)!
    p.totalReads += row.count
    p.readers.add(row.userId)
    p.lastReadDay =
      p.lastReadDay === null ? row.day : Math.max(p.lastReadDay, row.day)

    const kind = meta.unitKind ?? 'untyped'
    const k = kindStats.get(kind)!
    k.totalReads += row.count
    k.readers.add(row.userId)
    k.lastReadDay =
      k.lastReadDay === null ? row.day : Math.max(k.lastReadDay, row.day)
  }

  const byPage = pageRows
    .map((page) => {
      const stats = pageStats.get(page.id)!
      return {
        pageId: page.id,
        key: page.key,
        unitKey: page.unitKey ?? null,
        unitKind: page.unitKind ?? null,
        title: page.title,
        totalReads: stats.totalReads,
        uniqueReaders: stats.readers.size,
        lastReadDay: stats.lastReadDay,
      }
    })
    .sort((a, b) => b.totalReads - a.totalReads || a.key.localeCompare(b.key))
    .slice(0, MAX_PAGES_SUMMARY)

  const byKind = [...kindStats.entries()]
    .map(([kind, stats]) => ({
      kind,
      pageCount: stats.pageCount,
      totalReads: stats.totalReads,
      uniqueReaders: stats.readers.size,
      lastReadDay: stats.lastReadDay,
      unread: stats.totalReads === 0,
    }))
    .sort((a, b) => a.kind.localeCompare(b.kind))

  const unreadKinds = byKind
    .filter((entry) => entry.unread && entry.kind !== 'untyped')
    .map((entry) => entry.kind)

  return {
    data: docsPageReadsSummarySchema.parse({
      object: 'projects.docs-page-reads',
      projectId: scope.projectId,
      days,
      sinceDay,
      untilDay,
      totalReads,
      uniqueReaders: allReaders.size,
      byPage,
      byKind,
      unreadKinds,
    }),
    error: null,
  }
}
