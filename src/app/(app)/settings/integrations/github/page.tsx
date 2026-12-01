import { Suspense } from 'react'
import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { GitHubIntegrationData } from './_components/github-integration-data.js'
import { Skeleton } from '@/design-system/data/skeleton'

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
      <Suspense fallback={<Skeleton className="h-64" />}>
        <GitHubIntegrationData
          orgId={orgId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
