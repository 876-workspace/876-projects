'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type { Layout } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'

import { CompleteList } from '@/features/lists/complete-list'
import { ListRowMenu, phoneRowActions } from '@/features/lists/list-row-menu'
import { RecordName } from '@/features/lists/list-cells'
import type { ListRowAction } from '@/features/lists/list-types'
import { useConfirm } from '@/features/lists/use-confirm'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { Callout } from '@/design-system/data/callout'
import { completeColumns } from '@/design-system/data/complete-table'
import { PageTitle } from '@/design-system/layout/page'
import { layoutsClient } from '@/lib/client'
import { recordDisplayName } from '@/lib/records/display-name'

type Row = Layout & { id: string; appliesTo: string }

const ENTITY_ORDER: readonly string[] = ['project', 'goal', 'work-item']

function entityTitle(entity: string) {
  if (entity === 'work-item') return 'Work items'
  return `${entity[0]?.toUpperCase()}${entity.slice(1)}s`
}

const layoutHref = ({ id }: Row) =>
  `/settings/layouts/${encodeURIComponent(id)}/edit`

const sectionsOf = ({ sections }: Row) =>
  `${sections.length} section${sections.length === 1 ? '' : 's'}`

const HEADER = {
  title: <PageTitle>Layouts</PageTitle>,
  actions: [
    newAction('settings.layouts', '/settings/layouts/new', 'New layout'),
  ],
}

const COPY = {
  section: 'Layouts',
  noun: 'layouts',
  empty: {
    title: 'No layouts yet',
    description: 'Create one to control which fields forms show.',
  },
  noResults: { title: 'No layouts match' },
  error: { title: 'Layouts could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search layouts…',
  text: (row: Row) => `${row.name} ${row.appliesTo}`,
}

export function LayoutsSettings({
  layouts,
  typeNames,
  error: loadError,
}: {
  layouts: readonly Layout[]
  typeNames: Record<string, string>
  error?: ListLoadError | null
}) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)
  const { ask, dialog } = useConfirm()

  const rows = useMemo<Row[]>(
    () =>
      // A built-in layout without an ID cannot be opened or changed.
      layouts
        .map((layout, index) => ({
          ...layout,
          id: layout.id ?? `built-in-${index}`,
          appliesTo: `${entityTitle(layout.entity)}${
            layout.workItemTypeId
              ? ` · ${recordDisplayName(typeNames[layout.workItemTypeId], 'Type unavailable', layout.workItemTypeId)}`
              : ''
          }`,
        }))
        .sort(
          (a, b) =>
            ENTITY_ORDER.indexOf(a.entity) - ENTITY_ORDER.indexOf(b.entity)
        ),
    [layouts, typeNames]
  )
  const stored = useMemo(
    () => new Set(layouts.flatMap(({ id }) => id ?? [])),
    [layouts]
  )

  const { columns, phoneRow } = useMemo(() => {
    async function run(
      id: string,
      change: (id: string) => Promise<{ error: ClientAppError | null }>
    ) {
      setPendingId(id)
      setError(null)
      const result = await change(id)
      setPendingId(null)
      if (result.error) setError(result.error)
      else router.refresh()
    }
    const actionsOf = (row: Row): ListRowAction[] => {
      if (!stored.has(row.id)) return []
      const disabled = pendingId === row.id
      return [
        ...(row.isDefault
          ? []
          : [
              {
                label: 'Make default',
                disabled,
                onSelect: () => void run(row.id, layoutsClient.makeDefault),
              },
            ]),
        { label: 'Edit', href: layoutHref(row) },
        {
          label: 'Remove',
          disabled,
          destructive: true,
          onSelect: () =>
            ask({
              title: `Remove ${row.name}?`,
              description: 'This can’t be undone.',
              submitLabel: 'Remove',
              run: () => void run(row.id, layoutsClient.delete),
            }),
        },
      ]
    }
    return {
      columns: completeColumns<Row>([
        {
          id: 'name',
          label: 'Layout',
          value: (row) => row.name,
          cell: (row) => (
            <RecordName
              name={row.name}
              href={stored.has(row.id) ? layoutHref(row) : undefined}
              detail={row.isDefault ? 'Default' : null}
            />
          ),
        },
        {
          id: 'appliesTo',
          label: 'Applies to',
          value: (row) => row.appliesTo,
          cell: (row) => row.appliesTo,
        },
        {
          id: 'sections',
          label: 'Sections',
          value: (row) => row.sections.length,
          cell: sectionsOf,
        },
        {
          id: 'version',
          label: 'Version',
          value: (row) => row.version,
          cell: (row) => `v${row.version}`,
        },
        {
          id: 'actions',
          label: 'Actions',
          align: 'right',
          cell: (row) => <ListRowMenu actions={actionsOf(row)} />,
        },
      ]),
      phoneRow: {
        primary: (row: Row) => row.name,
        secondary: (row: Row) => [
          row.appliesTo,
          row.isDefault ? 'Default' : null,
          sectionsOf(row),
          `v${row.version}`,
        ],
        actions: (row: Row) => phoneRowActions(actionsOf(row)),
      },
    }
  }, [ask, pendingId, router, stored])

  return (
    <CompleteList
      surface="page"
      resource="projects.layouts"
      copy={COPY}
      rows={rows}
      columns={columns}
      phoneRow={phoneRow}
      search={SEARCH}
      header={HEADER}
      error={loadError}
    >
      {error ? (
        <Callout tone="negative" role="alert" label="Layouts not saved">
          {error.message}
        </Callout>
      ) : null}
      {dialog}
    </CompleteList>
  )
}
