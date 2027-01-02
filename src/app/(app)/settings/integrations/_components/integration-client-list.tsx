'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ClientAppError } from '@876/projects/shared/core/client/index'

import { formatDay } from '@/features/finance/format-money'
import type { IntegrationClient } from '@/features/platform/types'
import { CompleteList } from '@/features/lists/complete-list'
import { RecordName } from '@/features/lists/list-cells'
import { ListRowMenu, phoneRowActions } from '@/features/lists/list-row-menu'
import type { ListRowAction } from '@/features/lists/list-types'
import { useConfirm } from '@/features/lists/use-confirm'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { Callout } from '@/design-system/data/callout'
import { completeColumns } from '@/design-system/data/complete-table'
import { PageTitle } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { buttonVariants } from '@/design-system/primitives/button'
import { integrationClientsClient } from '@/lib/client'
import Link from 'next/link'

const statusOf = ({ revokedAt }: IntegrationClient) =>
  revokedAt === null ? 'Active' : 'Revoked'

const Status = ({ client }: { client: IntegrationClient }) => (
  <Badge
    variant="dot"
    tone={client.revokedAt === null ? 'positive' : 'neutral'}
  >
    {statusOf(client)}
  </Badge>
)

const scopesOf = ({ scopes }: IntegrationClient) =>
  scopes.length === 0 ? 'No scopes' : scopes.join(' ')

const lastUsedOf = ({ lastUsedAt }: IntegrationClient) =>
  lastUsedAt === null ? '—' : formatDay(lastUsedAt)

const COPY = {
  section: 'Integration clients',
  noun: 'clients',
  empty: {
    title: 'No integration clients yet',
    description:
      'Clients call the Projects API with scoped credentials. A secret is shown once, when its client is created.',
  },
  noResults: { title: 'No clients match' },
  error: { title: 'Integration clients could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search clients…',
  text: (row: IntegrationClient) => `${row.name} ${row.scopes.join(' ')}`,
}

const HEADER = {
  title: <PageTitle>Integrations</PageTitle>,
  actions: [
    newAction(
      'settings.integrations',
      '/settings/integrations/new',
      'New client'
    ),
  ],
}

/** The clients that call the API, and revoking them. */
export function ProjectsIntegrationClientList({
  clients,
  error: loadError,
}: {
  clients: readonly IntegrationClient[]
  error?: ListLoadError | null
}) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)
  const { ask, dialog } = useConfirm()

  const { columns, phoneRow } = useMemo(() => {
    async function revoke(clientId: string) {
      setPendingId(clientId)
      setError(null)
      const result = await integrationClientsClient.revoke(clientId)
      setPendingId(null)
      if (result.error || !result.data) {
        setError({
          code: result.error?.code ?? 'projects/integration-revoke-failed',
          message: result.error?.message ?? 'The client could not be revoked.',
        })
        return
      }
      router.refresh()
    }
    const actionsOf = (row: IntegrationClient): ListRowAction[] =>
      row.revokedAt === null
        ? [
            {
              label: 'Revoke',
              destructive: true,
              disabled: pendingId === row.id,
              onSelect: () =>
                ask({
                  title: `Revoke ${row.name}?`,
                  description:
                    'It stops working straight away. This can’t be undone.',
                  submitLabel: 'Revoke',
                  run: () => void revoke(row.id),
                }),
            },
          ]
        : []
    return {
      columns: completeColumns<IntegrationClient>([
        {
          id: 'name',
          label: 'Client',
          value: (row) => row.name,
          cell: (row) => <RecordName name={row.name} />,
        },
        {
          id: 'status',
          label: 'Status',
          value: statusOf,
          cell: (row) => <Status client={row} />,
        },
        {
          id: 'scopes',
          label: 'Scopes',
          cellClassName: 'font-mono whitespace-normal',
          cell: scopesOf,
        },
        {
          id: 'lastUsed',
          label: 'Last used',
          value: (row) => row.lastUsedAt,
          cell: lastUsedOf,
        },
        {
          id: 'created',
          label: 'Created',
          value: (row) => row.createdAt,
          cell: (row) => formatDay(row.createdAt),
        },
        {
          id: 'actions',
          label: 'Actions',
          align: 'right',
          cell: (row) => <ListRowMenu actions={actionsOf(row)} />,
        },
      ]),
      phoneRow: {
        primary: (row: IntegrationClient) => row.name,
        secondary: (row: IntegrationClient) => [
          scopesOf(row),
          `Created ${formatDay(row.createdAt)}`,
        ],
        meta: (row: IntegrationClient) => <Status client={row} />,
        actions: (row: IntegrationClient) => phoneRowActions(actionsOf(row)),
      },
    }
  }, [ask, pendingId, router])

  return (
    <CompleteList
      surface="page"
      resource="projects.integration-clients"
      copy={COPY}
      rows={clients}
      columns={columns}
      phoneRow={phoneRow}
      search={SEARCH}
      header={HEADER}
      error={loadError}
    >
      <div>
        <Link
          href="/settings/integrations/github"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          GitHub App
        </Link>
      </div>
      {error ? (
        <Callout tone="negative" role="alert" label="Client not revoked">
          {error.message}
        </Callout>
      ) : null}
      {dialog}
    </CompleteList>
  )
}
