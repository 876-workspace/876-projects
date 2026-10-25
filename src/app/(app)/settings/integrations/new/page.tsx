import Link from 'next/link'

import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

import { IntegrationCreateForm } from './_components/integration-create-form.js'

export const metadata = { title: 'New integration client' }

export default async function NewIntegrationClientPage() {
  await requireAppAccess({ module: 'integrations', permission: 'projects.edit' })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/integrations" className="hover:text-fg">
          Integrations
        </Link>
      </p>
      <ProjectsPageHeader
        title="New client"
        description="The secret is shown once after creation."
      />
      <div className="max-w-3xl">
        <IntegrationCreateForm />
      </div>
    </div>
  )
}
