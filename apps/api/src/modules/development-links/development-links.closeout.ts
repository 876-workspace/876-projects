import { prisma } from '../../db/index.js'
import type { DailyReviewMergedCloseout } from '@876/projects/contracts'

const MAX_ROWS = 15
const MERGE_LOOKBACK_SECONDS = 30 * 24 * 60 * 60

type CloseoutRow = {
  issueId: string
  identifier: string
  title: string
  number: number
  mergedAt: bigint
  hasOpenRun: boolean
}

/** Live work state paired with signed/synced default-branch closing evidence. Never writes state. */
export async function listOpenMergeCloseout(
  tenantId: string,
  scope: {
    readableProjectIds: string[]
    readableTeamIds?: string[]
    requireTeam: boolean
  },
  through: number
): Promise<DailyReviewMergedCloseout> {
  if (!scope.readableProjectIds.length) return { items: [], more: false }
  const start = BigInt(Math.max(0, through - MERGE_LOOKBACK_SECONDS + 1))
  const end = BigInt(through)
  const rows = await prisma.$queryRaw<CloseoutRow[]>`
    WITH latest AS (
      SELECT DISTINCT ON (issue.id)
        issue.id AS "issueId", issue.identifier, issue.title,
        pr.number, pr.merged_at AS "mergedAt", pr.tenant_id
      FROM projects_issues AS issue
      JOIN projects_workflow_states AS workflow
        ON workflow.tenant_id = issue.tenant_id AND workflow.id = issue.workflow_state_id
      JOIN work_item_development_links AS link
        ON link.tenant_id = issue.tenant_id AND link.work_item_id = issue.id
        AND link.kind = 'pull-request' AND link.tier = 'closing'
      JOIN code_pull_requests AS pr
        ON pr.tenant_id = link.tenant_id AND pr.id = link.code_pull_request_id
        AND pr.repository_id = link.repository_id
      JOIN projects_repositories AS repo
        ON repo.tenant_id = pr.tenant_id AND repo.id = pr.repository_id
      JOIN projects_project_repositories AS project_repo
        ON project_repo.tenant_id = issue.tenant_id AND project_repo.project_id = issue.project_id
        AND project_repo.repository_id = repo.id
      WHERE issue.tenant_id = ${tenantId} AND issue.project_id = ANY(${scope.readableProjectIds}::text[])
        AND issue.deleted_at IS NULL AND issue.archived_at IS NULL
        AND issue.completed_at IS NULL AND issue.canceled_at IS NULL
        AND workflow.category NOT IN ('completed', 'canceled')
        AND (issue.team_id IS NOT NULL OR NOT ${scope.requireTeam}::boolean)
        AND (${scope.readableTeamIds === undefined}::boolean OR issue.team_id IS NULL
          OR issue.team_id = ANY(${scope.readableTeamIds ?? []}::text[]))
        AND pr.state = 'merged' AND NOT pr.draft AND pr.base_branch = repo.default_branch
        AND pr.merged_at >= ${start} AND pr.merged_at <= ${end}
      ORDER BY issue.id, pr.merged_at DESC, pr.id DESC
    )
    SELECT latest."issueId", latest.identifier, latest.title, latest.number, latest."mergedAt",
      EXISTS (
        SELECT 1 FROM projects_runs AS run
        WHERE run.tenant_id = latest.tenant_id AND run.issue_id = latest."issueId"
          AND run.status NOT IN ('completed', 'canceled')
      ) AS "hasOpenRun"
    FROM latest
    ORDER BY latest."mergedAt" DESC, latest."issueId" ASC
    LIMIT ${MAX_ROWS + 1}
  `
  return {
    items: rows
      .slice(0, MAX_ROWS)
      .map(({ issueId, identifier, title, number, mergedAt, hasOpenRun }) => ({
        issueId,
        identifier,
        title,
        number,
        mergedAt: Number(mergedAt),
        hasOpenRun,
      })),
    more: rows.length > MAX_ROWS,
  }
}
