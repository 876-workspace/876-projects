import { IssueDevelopmentLinksPanel } from './issue-development-links-panel.js'
import { projects } from '@/lib/clients/projects'

export async function IssueDevelopmentLinksData({
  orgId,
  issueRef,
  canEdit = true,
}: {
  orgId: string
  issueRef: string
  canEdit?: boolean
}) {
  const [result, pullRequests, issue] = await Promise.all([
    projects.developmentLinks.list(orgId, issueRef),
    projects.code.pullRequestsByIssue(orgId, issueRef),
    projects.issues.retrieve(orgId, issueRef),
  ])
  if (result.error) {
    return (
      <p role="alert" className="text-fg-muted text-caption px-4 py-2">
        Couldn&apos;t load development links.{' '}
        <a href="" className="text-info hover:underline">
          Retry
        </a>
      </p>
    )
  }
  return (
    <IssueDevelopmentLinksPanel
      issueRef={issueRef}
      branchName={issue.data?.branchName}
      canEdit={canEdit}
      links={result.data?.data ?? []}
      pullRequests={pullRequests.data?.data ?? []}
    />
  )
}
