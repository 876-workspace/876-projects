import Link from 'next/link'
import type { Metadata } from 'next'

import { NewLabelForm } from '@/features/projects/components/new-label-form'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'New label' }

export default async function NewLabelPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string }>
}) {
  const isGroup = (await searchParams).group === '1'
  await requireAppAccess({ module: 'issues', permission: 'labels.create' })

  return (
    <Page>
      <PageBack href="/labels" label="Labels" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/labels" className="hover:text-fg">
          Labels
        </Link>
      </p>
      <PageHeader>
        <PageTitle>{isGroup ? 'New label group' : 'New label'}</PageTitle>
      </PageHeader>
      <NewLabelForm isGroup={isGroup} />
    </Page>
  )
}
