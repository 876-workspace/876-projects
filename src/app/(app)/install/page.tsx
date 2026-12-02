import type { Metadata } from 'next'

import { Page, PageTitle } from '@/design-system/layout/page'
import { InstallGuide } from './_components/install-guide.js'

export const metadata: Metadata = { title: 'Install' }

export default function InstallPage() {
  return (
    <Page className="mx-auto w-full max-w-3xl">
      <PageTitle>Install</PageTitle>
      <InstallGuide />
    </Page>
  )
}
