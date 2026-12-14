import { Router } from 'express'
import {
  directoryMembersQuerySchema,
  type DirectoryMember,
} from '@876/projects/contracts'
import { providers } from '../../providers/index.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  getSessionPrincipal,
  requireInternalKeyOrSession,
} from '../../http/session-auth.js'
import {
  parseRequestInput,
  sendProjectsError,
  sendProjectsResult,
} from '../../http/result.js'
import {
  canReadSharedScope,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import { listMembers } from './projects.service.js'

export function createMemberDirectoryRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    async (req, res, next) => {
      const organizationId = String(req.params.organizationId)
      const query = parseRequestInput(directoryMembersQuerySchema, req.query, {
        rootParam: 'query',
      })
      if (query.error) return sendProjectsResult(res, query)
      try {
        const actor = await resolveProjectActor(req, res)
        if (actor.denied || actor.operatorRead)
          return sendProjectsError(res, 'projects/forbidden')

        let projectRoles: Map<string, string> | undefined
        if (query.data.project) {
          const scope = await resolveProjectScope(
            organizationId,
            query.data.project,
            actor,
            'read'
          )
          if (scope.error) return sendProjectsResult(res, scope.error)
          const members = await listMembers(
            organizationId,
            scope.scope.projectId
          )
          if (members.error) return sendProjectsResult(res, members)
          projectRoles = new Map(
            members.data.map((member) => [member.userId, member.role])
          )
        } else if (!canReadSharedScope(actor)) {
          return sendProjectsError(res, 'projects/forbidden')
        }

        // Only forward a bearer token already verified by the session guard.
        // Service and delegated credentials are never forwarded to Core.
        const token = getSessionPrincipal(res)
          ? req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
          : undefined
        const result = await providers.identity
          .createHostWorkspaceClient(token, req.header('x-request-id'))
          .members.list(organizationId)
        if (result.error)
          return sendProjectsError(res, 'projects/identity-unavailable')

        const search = query.data.q?.toLowerCase()
        const people: DirectoryMember[] = []
        for (const person of result.data.data) {
          if (person.status !== 'active') continue
          const projectRole = projectRoles?.get(person.user_id) ?? null
          if (projectRoles && !projectRole) continue
          const name =
            [person.first_name, person.last_name]
              .filter(Boolean)
              .join(' ')
              .trim() || 'Unnamed member'
          if (search && !name.toLowerCase().includes(search)) continue
          // The workspace client also returns email and avatar; neither is needed here.
          people.push({
            userId: person.user_id,
            membershipId: person.id,
            name,
            organizationRole: person.role,
            projectRole,
            position: person.position,
          })
        }
        people.sort(
          (a, b) =>
            a.name.localeCompare(b.name) ||
            a.membershipId.localeCompare(b.membershipId)
        )
        const offset = query.data.startingAfter
          ? people.findIndex(
              (person) => person.membershipId === query.data.startingAfter
            )
          : -1
        if (query.data.startingAfter && offset < 0)
          return sendProjectsError(res, 'projects/invalid-request')

        const start = offset + 1
        const members = people.slice(start, start + query.data.limit)
        return sendProjectsResult(res, {
          data: {
            members,
            nextStartingAfter:
              start + members.length < people.length
                ? (members.at(-1)?.membershipId ?? null)
                : null,
            directoryIncomplete: result.data.has_more,
          },
          error: null,
        })
      } catch (error) {
        if (error instanceof SessionIdentityUnavailable)
          return sendProjectsError(res, 'projects/identity-unavailable')
        next(error)
      }
    }
  )
  return router
}
