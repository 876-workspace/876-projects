import type { Response } from 'express'

import { prisma } from '../../db/index.js'
import {
  actorFromRequest,
  readableTeamIdsFor,
} from '../software/project-access.js'
import type { ListRequest } from './resource-list.js'

const teams = new WeakMap<Response, Promise<Map<string, string>>>()

/** Names of the active Teams the caller may read, looked up once a request. */
export function requestTeams({
  tenantId,
  req,
  res,
}: ListRequest): Promise<Map<string, string>> {
  const known = teams.get(res)
  if (known) return known
  const reading = readableTeamIdsFor(actorFromRequest(req, res)).then(
    async (readable) => {
      const rows = await prisma.team.findMany({
        where: { tenantId, ...(readable ? { id: { in: readable } } : {}) },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      })
      return new Map(rows.map((row) => [row.id, row.name]))
    }
  )
  teams.set(res, reading)
  return reading
}

/** The same Teams as choices of a filter. */
export const teamOptions = async (request: ListRequest) =>
  [...(await requestTeams(request))].map(([value, label]) => ({ value, label }))
