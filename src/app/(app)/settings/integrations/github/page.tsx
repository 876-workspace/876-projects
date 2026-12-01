import { Suspense } from 'react'
import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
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
      <PageBack href="/settings/integrations" label="Integrations" />
      <PageHeader>
        <PageTitle>GitHub integration</PageTitle>
        <PageDescription>
          Manage GitHub App connection, repositories, user mappings, automation
          rules, and sync health.
        </PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <GitHubIntegrationData
          orgId={orgId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
