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
import {
  Page,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { Skeleton } from '@/design-system/data/skeleton'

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
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageHeader>
        <PageTitle>Finance</PageTitle>
        <PageDescription>
          Billing projection, invoice handoff, and hour budgets.
        </PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-80 w-full" />}>
        <FinanceData projectId={projectId} period={period} />
      </Suspense>
    </Page>
  )
}
