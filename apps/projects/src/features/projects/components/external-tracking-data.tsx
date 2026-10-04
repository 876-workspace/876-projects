import { AppError } from '@876/ui/app-error'
import { projects } from '@/lib/clients/projects'
import { ExternalTrackingPanel } from './external-tracking-panel'

export async function ExternalTrackingData({
  orgId,
  issueRef,
  variant = 'standalone',
  projectId,
  title,
  canEdit,
  internalCategory,
  internalTypeKey,
}: {
  orgId: string
  issueRef: string
  variant?: 'standalone' | 'inspector'
  projectId: string
  title: string
  canEdit: boolean
  internalCategory?: string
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
      <AppError
        title="External tracking could not be loaded"
        error={
          error ?? {
            code: 'projects/invalid-response',
            message: 'GitHub configuration is unavailable.',
          }
        }
        variant="banner"
      />
    )
  const ids = new Set(
    associations.data?.data.map((association) => association.repositoryId)
  )
  return (
    <ExternalTrackingPanel
      variant={variant}
      issueRef={issueRef}
      title={title}
      projectId={projectId}
      links={links.data?.data ?? []}
      config={config.data}
      repositories={(repositories.data?.data ?? [])
        .filter((repository) => ids.has(repository.id))
        .map((repository) => ({ id: repository.id, name: repository.name }))}
      canEdit={canEdit}
      internalCategory={internalCategory}
      internalTypeKey={internalTypeKey}
    />
  )
}
