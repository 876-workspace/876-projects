import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'
import { redirectToHostedPage } from '@/app-host/hosted-redirect'

import { FinanceData } from '@/features/finance/components/finance-data'
import { resolvePeriod } from '@/lib/period'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Finance')
}

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ from?: string; to?: string }>
}

export default async function ProjectFinancePage({
  params,
  searchParams,
}: Props) {
  redirectToHostedPage('/projects/:id/finance', {
    projectId: (await params).projectId,
    searchParams: await searchParams,
  })
  await requireAppAccess({
    module: 'project-finance',
    permission: 'projects.view',
  })
  await requireProjectsContext()
  const { projectId } = await params
  const period = resolvePeriod(await searchParams)

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title="Finance"
        description="Billing projection, invoice handoff, and hour budgets."
      />
      <Suspense fallback={<ProjectsSkeleton className="h-80 w-full" />}>
        <FinanceData projectId={projectId} period={period} />
      </Suspense>
    </div>
  )
}
