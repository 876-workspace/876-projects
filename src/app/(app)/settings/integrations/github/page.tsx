import { Suspense } from 'react'
import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { GitHubIntegrationsManager } from '@/features/projects/components/github-integrations-manager'

export const metadata: Metadata = { title: 'GitHub · Integrations · Settings' }

export default async function SettingsGitHubIntegrationPage() {
  const access = await requireAppAccess({
    module: 'integrations',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ProjectsPageHeader
        title="GitHub integration"
        description="Manage GitHub App connection, repositories, user mappings, automation rules, and sync health."
      />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <GitHubIntegrationData
          orgId={orgId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}

export async function GitHubIntegrationData({
  orgId,
  canEdit,
}: {
  orgId: string
  canEdit: boolean
}) {
  const [overviewResult, shadowResult, userLinksResult] = await Promise.all([
    projects.code.getOverview(orgId),
    projects.code.listShadowResults(orgId),
    projects.code.listUserLinks(orgId),
  ])

  if (overviewResult.error) {
    return (
      <ProjectsNotice
        title="GitHub overview could not be loaded"
        description={overviewResult.error.message}
      />
    )
  }

  return (
    <GitHubIntegrationsManager
      overview={overviewResult.data}
      shadowResults={shadowResult.data ?? []}
      userLinks={userLinksResult.data?.data ?? []}
      canEdit={canEdit}
    />
  )
}
