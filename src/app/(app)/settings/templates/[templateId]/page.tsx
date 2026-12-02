import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { TemplateDetailData } from '@/features/templates/components/template-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { PageBack } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Template' }

type Props = {
  params: Promise<{ templateId: string }>
  searchParams: Promise<{ start?: string }>
}

export default async function TemplateDetailPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { templateId } = await params
  const { start } = await searchParams

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/templates" label="Templates" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/templates" className="hover:text-fg">
          Templates
        </Link>
      </p>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <TemplateDetailData
          orgId={orgId}
          templateId={decodeURIComponent(templateId)}
          start={start}
        />
      </Suspense>
    </div>
  )
}
