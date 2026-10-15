import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { FinanceData } from '@/features/finance/components/finance-data'
import { resolvePeriod } from '@/lib/period'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../_components/project-tabs'

export const metadata: Metadata = { title: 'Finance' }

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ from?: string; to?: string }>
}

export default async function ProjectFinancePage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({ module: 'project-finance', permission: 'projects.view' })
  await requireProjectsContext()
  const { projectId } = await params
  const period = resolvePeriod(await searchParams)

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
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
