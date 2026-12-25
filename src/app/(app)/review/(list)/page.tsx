import type { Metadata } from 'next'

import { Page } from '@/design-system/layout/page'
import { serveListRows } from '@/features/lists/load-list'
import { ReviewsList } from '@/features/lists/reviews-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Review' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ReviewPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.reviews', await searchParams)
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <ReviewsList
        served={served}
        basePath="/review"
        canMaintain={canAccess(access, 'docs.maintain')}
      />
    </Page>
  )
}
