import type { Metadata } from 'next'

import { Page, PageTitle } from '@/design-system/layout/page'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { InstallGuide } from './_components/install-guide.js'

export const metadata: Metadata = { title: 'Install' }

export default async function InstallPage() {
  await requireProjectsContext()

  return (
    <Page className="mx-auto w-full max-w-3xl">
      <PageTitle>Install</PageTitle>
      <InstallGuide />
    </Page>
  )
}
