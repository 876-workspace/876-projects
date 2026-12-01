import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { EditBudgetData } from '@/features/finance/components/edit-budget-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Edit budget' }

type Props = { params: Promise<{ projectId: string; budgetId: string }> }

export default async function EditBudgetPage({ params }: Props) {
  await requireAppAccess({
    module: 'project-finance',
    permission: 'projects.edit',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, budgetId } = await params
  const financeHref = `/projects/${encodeURIComponent(projectId)}/finance`

  return (
    <Page>
      <PageBack href={financeHref} label="Finance" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href={financeHref} className="hover:text-fg">
            Finance
          </Link>
        </p>
        <PageTitle>Edit budget</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <EditBudgetData
          orgId={orgId}
          projectId={projectId}
          budgetId={budgetId}
        />
      </Suspense>
    </Page>
  )
}
