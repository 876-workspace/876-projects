import type { Metadata } from 'next'

import { serveListRows } from '@/features/lists/load-list'
import { resolveCrmAccessViewer } from '@/lib/auth/app-access'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Callout } from '@/design-system/data/callout'

import { loadInvitableProjects } from '../_data.js'
import { UsersInvitationsSection } from '../_components/users-invitations-section.js'
import { UsersList } from '../_components/users-list.js'

export const metadata: Metadata = { title: 'Users' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function UsersListPage({ searchParams }: Props) {
  await requireAppPermission('members.view')
  const { orgId } = await requireProjectsContext()
  const [access, served] = await Promise.all([
    resolveCrmAccessViewer(orgId),
    serveListRows('projects.users', await searchParams),
  ])
  // The layout above has already refused a viewer who may not read members.
  const viewer = access.status === 'ok' ? access.viewer : null
  const invitable = viewer?.canInviteMembers
    ? await loadInvitableProjects(orgId)
    : null

  return (
    <div className="flex min-w-0 flex-col gap-3 md:gap-4">
      <UsersList
        served={served}
        canManageMembers={Boolean(viewer?.canManageMembers)}
        canInviteMembers={Boolean(viewer?.canInviteMembers)}
        viewerMembershipId={viewer?.membershipId ?? null}
      >
        {invitable ? (
          <>
            {invitable.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Projects could not be loaded"
              >
                {invitable.error.message}
              </Callout>
            ) : null}
            <UsersInvitationsSection projects={invitable.projects} />
          </>
        ) : null}
      </UsersList>
    </div>
  )
}
