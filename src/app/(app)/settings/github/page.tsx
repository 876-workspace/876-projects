import Link from 'next/link'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { GitHubConfiguration } from '@/features/projects/components/github-configuration'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'GitHub issue tracking' }

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export default async function GitHubSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>
}) {
  const access = await requireAppAccess({
    module: 'integrations',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { project } = await searchParams
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>GitHub issue tracking</PageTitle>
        <PageDescription>
          Publish selected formal work to GitHub. Projects continues to own
          implementation and verification.
        </PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-64" />}>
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
      <Callout
        tone="negative"
        role="alert"
        label="GitHub configuration could not be loaded"
      >
        {error.message}
      </Callout>
    )
  const project = projectList.data?.data.find((item) => item.id === selected)
  if (!project)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Projects</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2">
            <p className="text-fg text-small">Select a project:</p>
            {projectList.data?.data.map((item) => (
              <Link
                className={`${linkClass} text-small block w-fit`}
                key={item.id}
                href={`/settings/github?project=${item.id}`}
              >
                {item.name}
              </Link>
            ))}
          </div>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption border-t">
          {`${projectList.data?.data.length ?? 0} projects in this view`}
        </CardFooter>
      </Card>
    )
  const [config, associations, repositories] = await Promise.all([
    projects.externalWorkItems.getConfig(orgId, project.id),
    projects.delivery.repositories.listByProject(orgId, project.id),
    projects.delivery.repositories.list(orgId),
  ])
  const loadError = config.error ?? associations.error ?? repositories.error
  if (loadError || !config.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Repository settings could not be loaded"
      >
        {loadError?.message ?? 'Configuration unavailable.'}
      </Callout>
    )
  const associated = new Set(
    associations.data?.data.map((item) => item.repositoryId)
  )
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-fg text-small font-medium">{project.name}</h2>
      <Link className={`${linkClass} text-small w-fit`} href="/settings/github">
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
