import { projects } from '@/lib/clients/projects'
import { ExternalTrackingPanel } from './external-tracking-panel'

export async function ExternalTrackingData({
  orgId,
  issueRef,
  projectId,
  title,
  canEdit,
  internalTypeKey,
}: {
  orgId: string
  issueRef: string
  projectId: string
  title: string
  canEdit: boolean
  internalTypeKey?: string
}) {
  const [links, config, associations, repositories] = await Promise.all([
    projects.externalWorkItems.list(orgId, issueRef),
    projects.externalWorkItems.getConfig(orgId, projectId),
    projects.delivery.repositories.listByProject(orgId, projectId),
    projects.delivery.repositories.list(orgId),
  ])
  const error =
    links.error ?? config.error ?? associations.error ?? repositories.error
  if (error || !config.data)
    return (
      <p role="alert" className="text-muted-foreground text-xs">
        Couldn&apos;t load GitHub status.{' '}
        <a href="" className="text-info hover:underline">
          Retry
        </a>
      </p>
    )
  const ids = new Set(
    associations.data?.data.map((association) => association.repositoryId)
  )
  return (
    <ExternalTrackingPanel
      issueRef={issueRef}
      title={title}
      projectId={projectId}
      links={links.data?.data ?? []}
      config={config.data}
      repositories={(repositories.data?.data ?? [])
        .filter((repository) => ids.has(repository.id))
        .map((repository) => ({ id: repository.id, name: repository.name }))}
      canEdit={canEdit}
      internalTypeKey={internalTypeKey}
    />
  )
}
