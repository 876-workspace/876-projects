import Link from 'next/link'
import { Suspense } from 'react'
import { AppError } from '@876/ui/app-error'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { GitHubConfiguration } from '@/features/projects/components/github-configuration'

export const metadata = { title: 'GitHub issue tracking' }
export default async function GitHubSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { project } = await searchParams
  return (
    <div className="space-y-5 px-4 py-5 sm:px-6">
      <PageBreadcrumb href="/settings" label="Settings" />
      <h1 className="876-page-title">GitHub issue tracking</h1>
      <p>
        Publish selected formal work to GitHub. Projects continues to own
        implementation and verification.
      </p>
      <Suspense fallback={<p>Loading configuration…</p>}>
        <ConfigurationData
          orgId={orgId}
          selected={project}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
async function ConfigurationData({
  orgId,
  selected,
  canEdit,
}: {
  orgId: string
  selected?: string
  canEdit: boolean
}) {
  const [projectList, types] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    projects.workItemTypes.list(orgId),
  ])
  const error = projectList.error ?? types.error
  if (error)
    return (
      <AppError
        title="GitHub configuration could not be loaded"
        error={error}
        variant="banner"
      />
    )
  const project = projectList.data?.data.find((item) => item.id === selected)
  if (!project)
    return (
      <div className="space-y-2">
        <p>Select a project:</p>
        {projectList.data?.data.map((item) => (
          <Link
            className="block underline"
            key={item.id}
            href={`/settings/github?project=${item.id}`}
          >
            {item.name}
          </Link>
        ))}
      </div>
    )
  const [config, associations, repositories] = await Promise.all([
    projects.externalWorkItems.getConfig(orgId, project.id),
    projects.delivery.repositories.listByProject(orgId, project.id),
    projects.delivery.repositories.list(orgId),
  ])
  const loadError = config.error ?? associations.error ?? repositories.error
  if (loadError || !config.data)
    return (
      <AppError
        title="Repository settings could not be loaded"
        error={
          loadError ?? {
            code: 'projects/invalid-response',
            message: 'Configuration unavailable.',
          }
        }
        variant="banner"
      />
    )
  const associated = new Set(
    associations.data?.data.map((item) => item.repositoryId)
  )
  return (
    <div className="space-y-4">
      <h2 className="font-semibold">{project.name}</h2>
      <Link className="underline" href="/settings/github">
        Choose another project
      </Link>
      <GitHubConfiguration
        availableRepositories={(repositories.data?.data ?? []).map((item) => ({
          id: item.id,
          name: item.name,
        }))}
        config={config.data}
        repositories={(repositories.data?.data ?? [])
          .filter((item) => associated.has(item.id))
          .map((item) => ({ id: item.id, name: item.name }))}
        workItemTypes={(types.data?.data ?? []).map((item) => ({
          key: item.key,
          name: item.name,
        }))}
        canEdit={canEdit}
      />
    </div>
  )
}
