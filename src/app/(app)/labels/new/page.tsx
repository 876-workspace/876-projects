import Link from 'next/link'
import type { Metadata } from 'next'

import { NewLabelForm } from '@/features/projects/components/new-label-form'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata: Metadata = { title: 'New label' }

export default async function NewLabelPage() {
  await requireAppAccess({ module: 'issues', permission: 'labels.create' })

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/labels" className="hover:text-fg">
          Labels
        </Link>
      </p>
      <ProjectsPageHeader title="New label" />
      <NewLabelForm />
    </div>
  )
}
