'use client'

import { useCallback, useMemo, type ReactNode } from 'react'
import type { UserListRow } from '@876/projects/contracts'

import { ListSection } from '@/features/lists/list-section'
import { NONE, RecordName } from '@/features/lists/list-cells'
import { UnlessViewSays } from '@/features/lists/unless-view-says'
import { useConfirm } from '@/features/lists/use-confirm'
import type { ListDefinition, ListPage } from '@/features/lists/list-types'
import { Callout } from '@/design-system/data/callout'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  formatMemberDate,
  memberName,
  memberRoleLabel,
} from '../_lib/member-utils.js'
import { MemberAvatar } from './member-avatar.js'
import { MemberRoleActions } from './member-role-actions.js'
import { useInviteActions, type InviteActions } from './use-invite-actions.js'

const STATUS_LABELS = {
  active: 'Active',
  invited: 'Invited',
  deactivated: 'Deactivated',
} as const

const person = (row: UserListRow) => ({
  id: row.id,
  role: row.role,
  first_name: row.firstName,
  last_name: row.lastName,
  email: row.email,
  avatar: row.avatar,
})

const nameOf = (row: UserListRow) => memberName(person(row))

/** An invitation has no record of its own to open. */
const userHref = (row: UserListRow) =>
  row.kind === 'member'
    ? `/settings/users/${encodeURIComponent(row.id)}`
    : undefined

const accessOf = ({ access }: UserListRow) =>
  access
    ? `${access.projectsAccess ? 'Active' : 'No access'}${
        access.memberType === 'guest' ? ' · Guest' : ''
      }`
    : 'Unavailable'

const named = (items: readonly { name: string; role: string }[]) =>
  items.map(({ name, role }) => `${name} (${role})`).join(', ')

const Status = ({ row }: { row: UserListRow }) =>
  row.status === 'active' ? (
    <span className="text-fg-muted">{STATUS_LABELS[row.status]}</span>
  ) : (
    <Badge tone="warning">{STATUS_LABELS[row.status]}</Badge>
  )

function userDefinition({
  canManageMembers,
  canInviteMembers,
  viewerMembershipId,
  invites,
  cancelInvite,
}: {
  canManageMembers: boolean
  canInviteMembers: boolean
  viewerMembershipId: string | null
  invites: InviteActions
  /** Asks first, then cancels the invitation. */
  cancelInvite: (row: UserListRow) => void
}): ListDefinition<UserListRow> {
  return {
    copy: {
      section: 'Users',
      noun: 'users',
      empty: { title: 'No users' },
      noResults: { title: 'No users match this view' },
      error: { title: 'Users could not be loaded' },
    },
    searchPlaceholder: 'Search users…',
    href: userHref,
    columns: () => ({
      member: {
        cell: (row) => (
          <RecordName
            name={nameOf(row)}
            href={userHref(row)}
            mark={<MemberAvatar member={person(row)} />}
            detail={
              row.kind === 'invite' && row.expiresAt
                ? `Invitation expires ${formatMemberDate(row.expiresAt)}`
                : (row.email ?? (row.userId ? `@${row.userId}` : null))
            }
          />
        ),
      },
      position: { cell: (row) => row.position ?? NONE },
      role: { cell: (row) => memberRoleLabel(row.role) },
      status: { cell: (row) => <Status row={row} /> },
      projectsAccess: {
        cell: (row) => (row.kind === 'invite' ? NONE : accessOf(row)),
      },
      teams: {
        cell: (row) =>
          row.access?.teams.length ? named(row.access.teams) : NONE,
      },
      projects: {
        cell: (row) =>
          row.access?.projects.length ? named(row.access.projects) : NONE,
      },
      manage: {
        cell: (row) => {
          if (row.kind === 'member')
            return canManageMembers ? (
              <MemberRoleActions
                key={row.role}
                member={person(row)}
                isSelf={row.id === viewerMembershipId}
              />
            ) : (
              NONE
            )
          if (!canInviteMembers) return NONE
          const disabled = invites.busyId === row.id
          return (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={() => void invites.copyLink(row)}
              >
                Copy link
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={() => void invites.resend(row)}
              >
                Resend
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() => cancelInvite(row)}
              >
                Cancel
              </Button>
            </div>
          )
        },
      },
    }),
    phoneRow: () => ({
      label: (row) => `View user ${nameOf(row)}`,
      leading: (row) => <MemberAvatar member={person(row)} />,
      primary: (row) => nameOf(row),
      secondary: (row) => [
        memberRoleLabel(row.role),
        row.position,
        row.kind === 'member' ? row.email : null,
      ],
      meta: (row) =>
        row.status === 'active' ? null : (
          <UnlessViewSays status={row.status}>
            <Status row={row} />
          </UnlessViewSays>
        ),
      actions: (row) =>
        row.kind === 'invite' && canInviteMembers
          ? [
              {
                label: 'Copy link',
                onSelect: () => void invites.copyLink(row),
              },
              { label: 'Resend', onSelect: () => void invites.resend(row) },
              {
                label: 'Cancel invitation',
                tone: 'destructive' as const,
                onSelect: () => cancelInvite(row),
              },
            ]
          : [],
    }),
  }
}

/** Members and open invitations, on the Users views. */
export function UsersList({
  served,
  canManageMembers = false,
  canInviteMembers = false,
  viewerMembershipId = null,
  children,
}: {
  served: ServedRows<ListPage<UserListRow>>
  canManageMembers?: boolean
  canInviteMembers?: boolean
  viewerMembershipId?: string | null
  /** The invitation form. */
  children?: ReactNode
}) {
  const invites = useInviteActions()
  const { ask, dialog } = useConfirm()
  const { cancel } = invites
  const cancelInvite = useCallback(
    (row: UserListRow) =>
      ask({
        title: `Cancel the invitation for ${nameOf(row)}?`,
        description: 'The invitation link stops working.',
        submitLabel: 'Cancel invitation',
        run: () => void cancel(row),
      }),
    [ask, cancel]
  )
  const definition = useMemo(
    () =>
      userDefinition({
        canManageMembers,
        canInviteMembers,
        viewerMembershipId,
        invites,
        cancelInvite,
      }),
    [
      canManageMembers,
      canInviteMembers,
      viewerMembershipId,
      invites,
      cancelInvite,
    ]
  )
  const { notice } = invites
  return (
    <ListSection definition={definition} served={served}>
      {children}
      {notice ? (
        <Callout
          tone={notice.tone}
          role={notice.tone === 'negative' ? 'alert' : 'status'}
          label={
            notice.tone === 'negative' ? 'Invitation action failed' : undefined
          }
        >
          {notice.message}
          {notice.url ? (
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-caption min-w-0 flex-1 truncate font-mono">
                {notice.url}
              </span>
              <Button
                size="sm"
                variant="secondary"
                type="button"
                onClick={() => invites.copy(notice.url!)}
              >
                Copy link
              </Button>
            </span>
          ) : null}
        </Callout>
      ) : null}
      {dialog}
    </ListSection>
  )
}
