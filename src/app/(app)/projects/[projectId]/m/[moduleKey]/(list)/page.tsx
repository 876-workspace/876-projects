import type { Metadata } from 'next'
import { moduleResourceKey } from '@876/projects/views'

import { Squares2X2Icon } from '@/components/ui/icons'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { serveListRows } from '@/features/lists/load-list'
import { loadListedModule, moduleHref } from '@/features/lists/load-module'
import { RecordsList } from '@/features/lists/records-list'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'

type Props = {
  params: Promise<{ projectId: string; moduleKey: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return projectMetadata(params, 'Records')
}

export default async function ProjectModuleRecordsPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.view',
  })
  const { projectId, moduleKey } = await params
  const [project, loaded] = await Promise.all([
    loadProjectOfIssues(projectId),
    loadListedModule(moduleKey),
  ])
  // The layout says which of them is not there.
  if (project.error || loaded.status !== 'ok') return null
  const { module: listed } = loaded
  const base = moduleHref(listed.key)
  return (
    <RecordsList
      module={listed}
      served={await serveListRows(
        moduleResourceKey(listed.key),
        await searchParams,
        { project: project.data.id },
        listed
      )}
      actions={[
        ...(canAccess(access, 'projects.edit')
          ? [
              newAction(
                'records',
                `${base}/new`,
                `New ${listed.singularName.toLowerCase()}`
              ),
            ]
          : []),
        {
          id: 'records.all',
          kind: 'link',
          href: base,
          label: 'All records',
          icon: <Squares2X2Icon aria-hidden="true" />,
          placement: 'overflow',
        },
      ]}
    />
  )
}
