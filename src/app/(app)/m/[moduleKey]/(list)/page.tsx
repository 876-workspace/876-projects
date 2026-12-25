import type { Metadata } from 'next'
import { moduleResourceKey } from '@876/projects/views'

import { ChartBarIcon } from '@/components/ui/icons'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { serveListRows } from '@/features/lists/load-list'
import { loadListedModule, moduleHref } from '@/features/lists/load-module'
import { RecordsList } from '@/features/lists/records-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Records' }

type Props = {
  params: Promise<{ moduleKey: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ModuleRecordsPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.view',
  })
  const loaded = await loadListedModule((await params).moduleKey)
  // The layout says why the module is not there.
  if (loaded.status !== 'ok') return null
  const { module: listed } = loaded
  const base = moduleHref(listed.key)
  const newLabel = `New ${listed.singularName.toLowerCase()}`
  const canAdd = canAccess(access, 'projects.edit')
  return (
    <RecordsList
      module={listed}
      served={await serveListRows(
        moduleResourceKey(listed.key),
        await searchParams,
        {},
        listed
      )}
      actions={[
        ...(canAdd ? [newAction('records', `${base}/new`, newLabel)] : []),
        {
          id: 'records.reports',
          kind: 'link',
          href: `${base}/reports`,
          label: 'Reports',
          icon: <ChartBarIcon aria-hidden="true" />,
          placement: 'overflow',
        },
      ]}
      emptyAction={
        canAdd ? { label: newLabel, href: `${base}/new` } : undefined
      }
    />
  )
}
