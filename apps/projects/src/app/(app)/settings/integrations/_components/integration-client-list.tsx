import { formatDay } from '@876/projects-ui/finance/format-money'
import type { IntegrationClient } from '@876/projects-ui/platform/types'

import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

function trimBase(base: string): string {
  return base.replace(/\/+$/, '')
}

/** Projects-owned integration client list. */
export function ProjectsIntegrationClientList({
  clients,
  revokeActionBase,
  canEdit = false,
}: {
  clients: readonly IntegrationClient[]
  revokeActionBase: string
  canEdit?: boolean
}) {
  if (clients.length === 0) {
    return (
      <ProjectsTableCard title="Clients">
        <p className="text-fg-muted text-small py-12 text-center">
          No integration clients yet
        </p>
      </ProjectsTableCard>
    )
  }

  return (
    <ProjectsTableCard
      title="Clients"
      footer={`${clients.length} clients in this view`}
    >
      <ul data-slot="integration-client-list" className="flex flex-col">
        {clients.map((client) => {
          const revoked = client.revokedAt !== null
          return (
            <li key={client.id} className="border-line border-b py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-fg text-small font-medium">
                  {client.name}
                </span>
                <StatusDot tone={revoked ? 'neutral' : 'positive'}>
                  {revoked ? 'Revoked' : 'Active'}
                </StatusDot>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {client.scopes.length === 0 ? (
                  <span className="text-fg-muted text-caption">No scopes</span>
                ) : (
                  client.scopes.map((scope) => (
                    <span
                      key={scope}
                      className="text-fg-muted text-caption font-mono"
                    >
                      {scope}
                    </span>
                  ))
                )}
              </div>
              <p className="text-fg-muted text-caption mt-2">
                Last used{' '}
                {client.lastUsedAt === null ? (
                  <span>—</span>
                ) : (
                  <span>{formatDay(client.lastUsedAt)}</span>
                )}
              </p>
              <p className="text-fg-muted text-caption mt-1">
                Created {formatDay(client.createdAt)}
              </p>
              {revoked ? (
                <p className="text-fg-muted text-caption mt-1">
                  Revoked {formatDay(client.revokedAt ?? 0)}
                </p>
              ) : canEdit ? (
                <form
                  action={`${trimBase(revokeActionBase)}/${encodeURIComponent(client.id)}`}
                  method="post"
                  className="mt-3"
                >
                  <ProjectsButton type="submit" variant="secondary" size="sm">
                    Revoke
                  </ProjectsButton>
                </form>
              ) : null}
            </li>
          )
        })}
      </ul>
    </ProjectsTableCard>
  )
}
