import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/workspace'
import { providers } from '../../providers/index.js'
import type { HostContext } from './host-context.js'
import { cachedHostRead } from './platform.service.js'

export function membersList(
  args: z.output<typeof contracts.membersListArgsSchema>,
  context: HostContext
) {
  return cachedHostRead('members.list', args, context, () =>
    providers.identity
      .createHostWorkspaceClient(context.accessToken, context.requestId)
      .members.list(...args)
  )
}

export function membersRetrieveMe(
  args: z.output<typeof contracts.membersRetrieveMeArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .members.retrieveMe(...args)
}

export function membersUpdate(
  args: z.output<typeof contracts.membersUpdateArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .members.update(...args)
}

export function membersDelete(
  args: z.output<typeof contracts.membersDeleteArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .members.delete(...args)
}

export function invitesList(
  args: z.output<typeof contracts.invitesListArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .invites.list(...args)
}

export function invitesCreate(
  args: z.output<typeof contracts.invitesCreateArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .invites.create(...args)
}

export function invitesRevoke(
  args: z.output<typeof contracts.invitesRevokeArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .invites.revoke(...args)
}

export async function invitesLink(
  args: z.output<typeof contracts.invitesLinkArgsSchema>,
  context: HostContext
) {
  const client = providers.identity.createHostWorkspaceClient(
    context.accessToken,
    context.requestId
  )
  if (!client.invites.link) {
    return {
      data: null,
      error: {
        code: 'invite/link-unavailable',
        message:
          'Rotating an invitation link in place is not supported by the active identity provider.',
      },
    }
  }
  return client.invites.link(...args)
}

export function appMembershipsListForMember(
  args: z.output<typeof contracts.appMembershipsListForMemberArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .appMemberships.listForMember(...args)
}

export function appMembershipsCreate(
  args: z.output<typeof contracts.appMembershipsCreateArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .appMemberships.create(...args)
}

export function appMembershipsUpdate(
  args: z.output<typeof contracts.appMembershipsUpdateArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .appMemberships.update(...args)
}

export function appMembershipsDelete(
  args: z.output<typeof contracts.appMembershipsDeleteArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .appMemberships.delete(...args)
}

export function orgAppRolesList(
  args: z.output<typeof contracts.orgAppRolesListArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .orgAppRoles.list(...args)
}

export function employeesList(
  args: z.output<typeof contracts.employeesListArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .employees.list(...args)
}

export function groupsList(
  args: z.output<typeof contracts.groupsListArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostWorkspaceClient(context.accessToken, context.requestId)
    .groups.list(...args)
}
