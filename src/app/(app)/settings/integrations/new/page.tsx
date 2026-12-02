import Link from 'next/link'

import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { IntegrationCreateForm } from './_components/integration-create-form.js'

export const metadata = { title: 'New integration client' }

export default async function NewIntegrationClientPage() {
  await requireAppAccess({ module: 'integrations', permission: 'projects.edit' })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/integrations" label="Integrations" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/integrations" className="hover:text-fg">
          Integrations
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New client</PageTitle>
        <PageDescription>
          The secret is shown once after creation.
        </PageDescription>
      </PageHeader>
      <div className="max-w-3xl">
        <IntegrationCreateForm />
      </div>
    </div>
  )
}
