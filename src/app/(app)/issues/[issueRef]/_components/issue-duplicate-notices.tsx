import {
  IssueDuplicateBanner,
  type IssueDuplicateNotice,
} from '@/features/projects/components/issue-duplicate-banner'
import { projects } from '@/lib/clients/projects'
import { loadIssue } from '@/lib/records/loaders'

/**
 * Reads directed duplicate relations for the issue page banner. Undirected
 * legacy rows are intentionally ignored here and remain in Relationships.
 */
export async function IssueDuplicateNotices({
  orgId,
  issueRef,
}: {
  orgId: string
  issueRef: string
}) {
  const issueResult = await loadIssue(orgId, issueRef)
  if (issueResult.error || !issueResult.data) return null
  const issue = issueResult.data
  const relationsResult = await projects.issueRelations.list(orgId, issueRef)
  if (relationsResult.error || !relationsResult.data) return null

  const directed = relationsResult.data.data.filter(
    (relation) => relation.type === 'duplicates' && relation.directed
  )
  if (!directed.length) return null

  const counterpartIds = directed.map((relation) =>
    relation.sourceIssueId === issue.id
      ? { id: relation.targetIssueId, relation: 'duplicate-of' as const }
      : { id: relation.sourceIssueId, relation: 'duplicated-by' as const }
  )
  const counterparts = await Promise.all(
    counterpartIds.map(({ id, relation }) =>
      projects.issues
        .retrieve(orgId, id)
        .then((result) => ({ relation, result }))
    )
  )
  const notices: IssueDuplicateNotice[] = counterparts.flatMap(
    ({ relation, result }) =>
      result.data
        ? [
            {
              relation,
              issue: {
                id: result.data.id,
                identifier: result.data.identifier,
                title: result.data.title,
              },
            },
          ]
        : []
  )
  return <IssueDuplicateBanner notices={notices} />
}
