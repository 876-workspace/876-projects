import { IssueDevelopmentLinksPanel } from './issue-development-links-panel'
import { projects } from '@/lib/clients/projects'

export async function IssueDevelopmentLinksData({
  orgId,
  issueRef,
}: {
  orgId: string
  issueRef: string
}) {
  const result = await projects.developmentLinks.list(orgId, issueRef)
  if (result.error) {
    return (
      <p role="alert" className="text-muted-foreground px-4 py-2 text-xs">
        Couldn&apos;t load development links.{' '}
        <a href="" className="text-info hover:underline">
          Retry
        </a>
      </p>
    )
  }
  return <IssueDevelopmentLinksPanel links={result.data?.data ?? []} />
}
