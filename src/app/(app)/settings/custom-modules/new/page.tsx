import Link from 'next/link'

import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { CustomModuleCreateForm } from './_components/custom-module-create-form.js'

export const metadata = { title: 'New custom module' }

export default async function NewCustomModulePage() {
  await requireAppAccess({
    module: 'custom-data',
    permission: 'settings.edit',
  })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/custom-modules" label="Custom modules" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/custom-modules" className="hover:text-fg">
          Custom modules
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New custom module</PageTitle>
      </PageHeader>
      <CustomModuleCreateForm />
    </div>
  )
}
