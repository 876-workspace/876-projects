import type { Metadata } from 'next'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { Page } from '@/design-system/layout/page'
import { LabelsList } from '@/features/lists/labels-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata: Metadata = { title: 'Labels' }

const ACTIONS: PageAction[] = [
  newAction('labels', '/labels/new', 'New label'),
  {
    id: 'labels.add-group',
    kind: 'link',
    href: '/labels/new?group=1',
    label: 'New group',
    placement: 'secondary',
  },
]

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function LabelsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const { orgId } = await requireProjectsContext()
  const canEdit = canAccess(access, 'labels.create')
  const [served, labels] = await Promise.all([
    serveListRows('projects.labels', await searchParams),
    canEdit ? projects.labels.list(orgId) : null,
  ])
  // Without the groups the list still names each label's group.
  const groups = labels
    ? (labels.data?.data ?? []).filter((label) => label.isGroup)
    : null
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <LabelsList
        served={served}
        groups={groups}
        actions={canEdit ? ACTIONS : []}
      />
    </Page>
  )
}
