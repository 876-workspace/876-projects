import type { ReactNode } from 'react'

import { Page } from '@/design-system/layout/page'
import { ModuleListLayout } from '@/features/lists/module-list-layout'

export default async function ModuleRecordsLayout({
  params,
  children,
}: {
  params: Promise<{ moduleKey: string }>
  children: ReactNode
}) {
  const { moduleKey } = await params
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <ModuleListLayout moduleKey={moduleKey}>{children}</ModuleListLayout>
    </Page>
  )
}
