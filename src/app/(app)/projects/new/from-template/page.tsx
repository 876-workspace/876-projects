import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { FromTemplateData } from '@/features/templates/components/from-template-data'
import type { FromTemplateSearch } from '@/types/templates'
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

export const metadata: Metadata = { title: 'New project from template' }

type Props = { searchParams: Promise<FromTemplateSearch> }

export default async function NewProjectFromTemplatePage({
  searchParams,
}: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const search = await searchParams

  return (
    <Page>
      <PageBack href="/projects" label="Projects" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New project from template</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <FromTemplateData orgId={orgId} search={search} />
      </Suspense>
    </Page>
  )
}
