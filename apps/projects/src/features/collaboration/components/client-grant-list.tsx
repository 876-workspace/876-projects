'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { clientGrantsClient } from '@/lib/client/collaboration'
import type { UiClientGrant } from '@/types/collaboration'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

export function ClientGrantList({
  projectId,
  grants,
  canRevoke,
}: {
  projectId: string
  grants: readonly UiClientGrant[]
  canRevoke: boolean
}) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)

  if (grants.length === 0) {
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No client grants yet
      </p>
    )
  }

  async function revoke(grantId: string) {
    if (pendingId !== null) return
    setPendingId(grantId)
    const result = await clientGrantsClient.revoke(projectId, grantId)
    setPendingId(null)
    if (result.error || !result.data) return
    router.refresh()
  }

  return (
    <ul data-slot="client-grant-list" className="flex flex-col gap-2">
      {grants.map((grant) => (
        <li
          key={grant.id}
          className="border-line rounded-[10px] border px-4 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-fg text-[12.5px] font-medium">
              {grant.userLabel}
            </span>
            <StatusDot
              tone={grant.revokedAt === null ? 'positive' : 'neutral'}
            >
              {grant.revokedAt === null ? 'Active' : 'Revoked'}
            </StatusDot>
          </div>
          {grant.revokedAt === null && canRevoke ? (
            <div className="mt-3">
              <ProjectsButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={pendingId !== null}
                onClick={() => revoke(grant.id)}
              >
                {pendingId === grant.id ? 'Revoking…' : 'Revoke'}
              </ProjectsButton>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
