import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { docsReadiness } from '@876/projects/docs-readiness'

/** Full-scope counts, grouped by the facts consumed by the shared classifier. */
export async function countUnitReadiness(
  tenantId: string,
  projectIds: string[]
) {
  if (!projectIds.length) return []
  const rows = await prisma.$queryRaw<
    Array<{
      projectId: string
      unitStatus: string | null
      hasPublishedContent: boolean
      awaitingApproval: boolean
      total: number
    }>
  >(Prisma.sql`
    SELECT facts.*, COUNT(*)::integer AS total FROM (
      SELECT p.project_id AS "projectId", p.unit_status AS "unitStatus",
        (p.published_revision_id IS NOT NULL) AS "hasPublishedContent",
        EXISTS (SELECT 1 FROM projects_docs_revisions r
          WHERE r.tenant_id = p.tenant_id AND r.project_id = p.project_id
            AND r.page_id = p.id AND r.state = 'draft' AND r.awaiting_approval) AS "awaitingApproval"
      FROM projects_docs_pages p
      WHERE p.tenant_id = ${tenantId} AND p.project_id IN (${Prisma.join(projectIds)})
        AND p.lifecycle = 'active' AND p.archived_at IS NULL AND p.unit_kind IS NOT NULL
    ) facts
    GROUP BY "projectId", "unitStatus", "hasPublishedContent", "awaitingApproval"
  `)
  return rows.map(({ total, ...facts }) => ({
    ...facts,
    _count: { _all: total },
  }))
}

/** Enumerate classifier inputs into a DB predicate so pagination/counts stay exact. */
export function unitReadinessFilter(
  current: boolean
): Prisma.DocsPageWhereInput[] {
  const filters: Prisma.DocsPageWhereInput[] = []
  for (const unitStatus of [null, 'stub', 'stale', 'written'])
    for (const hasPublishedContent of [false, true])
      for (const awaitingApproval of [false, true]) {
        if (
          (docsReadiness({
            unitStatus,
            hasPublishedContent,
            awaitingApproval,
          }) ===
            'current') !==
          current
        )
          continue
        filters.push({
          unitStatus:
            unitStatus === 'written'
              ? { notIn: ['stub', 'stale'] }
              : unitStatus,
          publishedRevisionId: hasPublishedContent ? { not: null } : null,
          revisions: awaitingApproval
            ? { some: { state: 'draft', awaitingApproval: true } }
            : { none: { state: 'draft', awaitingApproval: true } },
        })
      }
  return filters
}
