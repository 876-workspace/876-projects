import request from 'supertest'
import type { Express } from 'express'
import type { IssuedWorkHandoff } from '@876/projects/contracts'
import { prisma } from '../../../db/index.js'
import { SERVICE_HEADERS, type Workspace } from './fixture.js'

/** Every `/handoff` route, with a request that would succeed with a good key. */
export const AGENT_ROUTES = [
  { method: 'get', path: '/handoff' },
  { method: 'get', path: '/handoff/items/1/brief' },
  { method: 'get', path: '/handoff/decisions' },
  { method: 'post', path: '/handoff/items/1/start' },
  { method: 'post', path: '/handoff/items/1/update' },
  { method: 'post', path: '/handoff/items/1/blocked' },
  { method: 'post', path: '/handoff/items/1/finish' },
] as const

type Options = { key?: string | null; body?: string | object; type?: string }

/** Sends requests as a cloud agent: only a key, as `curl` would. */
export function agentClient(app: Express) {
  return (
    method: 'get' | 'post',
    path: string,
    { key, body, type }: Options = {}
  ) => {
    const call = request(app)[method](path)
    if (key) call.set('Authorization', `Bearer ${key}`)
    if (method === 'get') return call
    if (/\/finish(\?|$)/.test(path))
      return call
        .set('Content-Type', type ?? 'text/markdown')
        .send(body ?? '# Report\n\nDone.')
    if (/\/(update|blocked)$/.test(path))
      return call
        .set('Content-Type', type ?? 'application/json')
        .send(body ?? { message: 'Running the tests' })
    return call
  }
}

/** Creates a handoff over the API and returns it with its key. */
export async function handOver(
  app: Express,
  workspace: Workspace,
  briefs: { id: string }[],
  extra: object = {}
): Promise<{ handoff: IssuedWorkHandoff['handoff']; key: string }> {
  const response = await request(app)
    .post(workspace.base)
    .set(SERVICE_HEADERS)
    .send({
      briefIds: briefs.map(({ id }) => id),
      harness: 'claude-duet',
      model: 'example-model',
      ...extra,
    })
  if (response.status !== 201) throw new Error(JSON.stringify(response.body))
  return response.body.data
}

export async function sessionOf(handoffId: string, position: number) {
  const item = await prisma.workHandoffItem.findFirstOrThrow({
    where: { handoffId, position },
    include: {
      brief: true,
      issue: true,
      execution: {
        include: {
          runtimeBinding: true,
          issueClaims: true,
          reports: { orderBy: { sequence: 'asc' } },
          run: true,
        },
      },
    },
  })
  return { ...item, session: item.execution! }
}
