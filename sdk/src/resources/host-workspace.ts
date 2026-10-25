import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import * as contracts from '../host-contracts/workspace.js'
import { contextHeaders, type HostContext } from './host-context.js'

export function createWorkspaceOperations(
  runtime: Runtime,
  context: HostContext = {}
): contracts.WorkspaceOperations {
  return {
    members: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/members/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.membersListDataSchema
        ),
      retrieveMe: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/members/retrieve-me',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.membersRetrieveMeDataSchema
        ),
    },
    appMemberships: {
      listForMember: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/app-memberships/list-for-member',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.appMembershipsListForMemberDataSchema
        ),
      create: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/app-memberships/create',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.appMembershipsCreateDataSchema
        ),
      update: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/app-memberships/update',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.appMembershipsUpdateDataSchema
        ),
      delete: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/app-memberships/delete',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.appMembershipsDeleteDataSchema
        ),
    },
    orgAppRoles: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/org-app-roles/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.orgAppRolesListDataSchema
        ),
    },
    employees: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/employees/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.employeesListDataSchema
        ),
    },
    groups: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/workspace/groups/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.groupsListDataSchema
        ),
    },
  }
}
