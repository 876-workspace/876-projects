import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import Link from 'next/link'

import { PlanForm } from '@/features/collaboration/components/plan-form'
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

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'New plan')
}
export default async function NewPlanPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  const plansHref = `/projects/${encodeURIComponent(projectId)}/plans`
  return (
    <Page>
      <PageBack href={plansHref} label="Plans" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href={plansHref} className="hover:text-fg">
            Plans
          </Link>
        </p>
        <PageTitle>New plan</PageTitle>
      </PageHeader>
      <PlanForm
        projectId={projectId}
        draftScope={{
          tenantId: orgId,
          userId,
          projectId,
          planId: null,
          kind: 'plan',
        }}
      />
    </Page>
  )
}
