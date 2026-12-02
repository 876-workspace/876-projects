import type { Metadata } from 'next'
import { Suspense } from 'react'
import { InitiativeDetailData } from '@/features/initiatives/initiative-detail-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { Card, CardContent } from '@/design-system/data/card'
import { Page, PageBack } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Initiative' }

type Props = { params: Promise<{ initiativeId: string }> }

export default async function InitiativeDetailPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { initiativeId } = await params

  return (
    <Page>
      <PageBack href="/initiatives" label="Initiatives" />
      <Suspense
        fallback={
          <Card>
            <CardContent>
              <div
                aria-hidden="true"
                className="bg-fg/[0.06] h-64 animate-pulse rounded-lg"
              />
            </CardContent>
          </Card>
        }
      >
        <InitiativeDetailData
          initiativeId={decodeURIComponent(initiativeId)}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
