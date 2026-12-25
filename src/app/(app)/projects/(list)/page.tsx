import type { Metadata } from 'next'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { Page } from '@/design-system/layout/page'
import { serveListRows } from '@/features/lists/load-list'
import { ProjectsList } from '@/features/lists/projects-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Projects' }

const UPDATES: PageAction = {
  id: 'projects.updates',
  kind: 'link',
  href: '/project-updates',
  label: 'Project updates',
  placement: 'secondary',
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ProjectsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.projects', await searchParams)
  const newHref = canAccess(access, 'projects.create')
    ? '/projects/new'
    : undefined
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <ProjectsList
        served={served}
        newHref={newHref}
        actions={[
          ...(newHref ? [newAction('projects', newHref, 'New project')] : []),
          UPDATES,
        ]}
      />
    </Page>
  )
}
