import Link from 'next/link'

import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

import { CustomModuleCreateForm } from './_components/custom-module-create-form.js'

export const metadata = { title: 'New custom module' }

export default async function NewCustomModulePage() {
  await requireAppAccess({
    module: 'custom-data',
    permission: 'settings.edit',
  })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/custom-modules" className="hover:text-fg">
          Custom modules
        </Link>
      </p>
      <ProjectsPageHeader title="New custom module" />
      <CustomModuleCreateForm />
    </div>
  )
}
