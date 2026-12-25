import {
  deriveShippedStateFromRelease,
  unitDisplayName,
  type ShippedState,
} from '@/features/projects/releases/release-helpers'
import { canAccessModule } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { loadIssue } from '@/lib/records/loaders'
import { IssueDevelopmentLinksPanel } from './issue-development-links-panel.js'

export async function IssueDevelopmentLinksData({
  orgId,
  issueRef,
  canEdit = true,
}: {
  orgId: string
  issueRef: string
  canEdit?: boolean
}) {
  const access = await requireAppAccess({})
  const [result, pullRequests, issue] = await Promise.all([
    projects.developmentLinks.list(orgId, issueRef),
    projects.code.pullRequestsByIssue(orgId, issueRef),
    loadIssue(orgId, issueRef),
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

  let shippedState: ShippedState | null = null
  const issueData = issue.data
  const links = result.data?.data ?? []
  const prList = pullRequests.data?.data ?? []

  if (issueData?.releaseId && issueData.projectId) {
    const releaseResult = await projects.releases.retrieve(
      orgId,
      issueData.projectId,
      issueData.releaseId
    )
    if (releaseResult.data) {
      const unitResult = await projects.releaseUnits.retrieve(
        orgId,
        issueData.projectId,
        releaseResult.data.releaseUnitId
      )
      const unitLabel = unitResult.data
        ? unitDisplayName(unitResult.data)
        : releaseResult.data.releaseUnitId
      shippedState = deriveShippedStateFromRelease(
        releaseResult.data,
        releaseResult.data.deployments,
        unitLabel
      )
    }
  } else if (
    prList.some((pr) => pr.state === 'merged') ||
    links.some(
      (link) => link.kind === 'pull-request' && link.state === 'merged'
    )
  ) {
    shippedState = { kind: 'waiting' }
  }

  return (
    <IssueDevelopmentLinksPanel
      issueRef={issueRef}
      branchName={issueData?.branchName}
      canEdit={canEdit}
      links={links}
      pullRequests={prList}
      shippedState={shippedState}
      showDiffs={canAccessModule(access, 'git-diffs')}
    />
  )
}
