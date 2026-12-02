import { loadMemberLabels } from '@/features/projects/member-labels'
import { listAttachmentLinks } from '@/lib/attachment-links'
import { projects } from '@/lib/clients/projects'

import { mapClientGrant } from '../mappers.js'
import { ClientGrantList } from './client-grant-list.js'
import { GrantInviteForm, SharedFilesForm } from './client-forms.js'
import { ClientVisibleToggle } from './client-visible-toggle.js'
import { Callout } from '@/design-system/data/callout'

export async function ProjectClientsData({
  orgId,
  projectId,
  canEdit,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
}) {
  const [grantsResult, membersResult, filesResult] = await Promise.all([
    projects.clientGrants.list(orgId, projectId, {
      limit: 100,
      includeRevoked: true,
    }),
    loadMemberLabels(orgId),
    listAttachmentLinks(orgId, projectId),
  ])
  if (grantsResult.error || !grantsResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Client grants could not be loaded"
      >
        {grantsResult.error?.message ?? 'Client grants could not be loaded.'}
      </Callout>
    )

  const files = filesResult.data ?? []

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section aria-label="Client grants" className="flex flex-col gap-4">
        <div>
          <h2 className="text-fg text-small font-medium">Clients</h2>
          <p className="text-fg-muted text-caption">
            Invited members open the client portal. Revoked grants lose access
            immediately.
          </p>
        </div>
        {canEdit ? <GrantInviteForm projectId={projectId} /> : null}
        <ClientGrantList
          projectId={projectId}
          grants={grantsResult.data.data.map((grant) =>
            mapClientGrant(grant, membersResult.labels)
          )}
          canRevoke={canEdit}
        />
      </section>
      <section aria-label="Shared files" className="flex flex-col gap-4">
        <div>
          <h2 className="text-fg text-small font-medium">Shared files</h2>
          <p className="text-fg-muted text-caption">
            Links shared here can be made client visible. Only visible links
            appear in the portal.
          </p>
        </div>
        {canEdit ? <SharedFilesForm projectId={projectId} /> : null}
        {filesResult.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Shared files could not be loaded"
          >
            {filesResult.error.message}
          </Callout>
        ) : files.length === 0 ? (
          <p className="text-fg-muted text-small py-6 text-center">
            No shared files yet
          </p>
        ) : (
          <ul data-slot="shared-files-list" className="flex flex-col gap-2">
            {files.map((file) => (
              <li
                key={file.id}
                className="border-line flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-4 py-3"
              >
                <span className="text-fg text-small font-medium">
                  {file.name ?? file.url}
                </span>
                {canEdit ? (
                  <ClientVisibleToggle
                    endpoint={`/api/projects/${encodeURIComponent(projectId)}/attachments/${encodeURIComponent(file.id)}/visibility`}
                    initialVisible={file.clientVisible}
                    label={file.name ?? file.url}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
