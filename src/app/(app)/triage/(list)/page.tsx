import type { Metadata } from 'next'

import { Page } from '@/design-system/layout/page'
import { TriageList } from '@/features/lists/triage-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Triage' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function TriagePage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const served = await serveListRows('projects.triage', await searchParams)
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <TriageList
        served={served}
        canEdit={canAccess(access, 'projects.edit')}
      />
    </Page>
  )
}
