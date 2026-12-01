import { CatalogUsageData } from '@/features/delivery/components/catalog-usage'
import { Suspense } from 'react'
import Link from 'next/link'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { CatalogueRelationshipData } from '../../_components/catalog-relationship-detail.js'
import { Card, CardContent } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'

export default async function CatalogueDetailPage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const { key } = await params
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link href="/runs/ai-catalog?tab=organizations">
            AI Runtime Catalogue
          </Link>
        }
        title={key}
      />
      <Card>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-52" />}>
            <CatalogueRelationshipData
              orgId={orgId}
              entryKey={key}
              kind="organizations"
            />
          </Suspense>
        </CardContent>
      </Card>
      <Suspense fallback={<Skeleton className="h-24" />}>
        <CatalogUsageData orgId={orgId} kind="organization" entryKey={key} />
      </Suspense>
    </div>
  )
}
