'use client'

import type { IntegrationClient } from '@/features/platform/types'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { integrationClientsClient } from '@/lib/client'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

type Props = {
  clients: readonly IntegrationClient[]
}

export function IntegrationClientsManager({ clients }: Props) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)

  const active = clients.filter((client) => client.revokedAt === null)
  if (active.length === 0) return null

  async function revoke(clientId: string) {
    if (pendingId) return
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

  return (
    <section
      aria-label="Revoke integration clients"
      className="flex flex-col gap-2"
    >
      {error ? (
        <Callout tone="negative" role="alert" label="Client not revoked">
          {error.message}
        </Callout>
      ) : null}
      {active.map((client) => (
        <div
          key={client.id}
          data-slot="integration-client-manage-row"
          className="border-line flex flex-wrap items-center gap-2 rounded-[14px] border px-4 py-2.5"
        >
          <span className="text-fg text-small min-w-0 flex-1 truncate font-medium">
            {client.name}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={pendingId === client.id}
            onClick={() => void revoke(client.id)}
          >
            Revoke
          </Button>
        </div>
      ))}
    </section>
  )
}
