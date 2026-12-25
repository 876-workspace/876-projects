import { createProjectsServiceClient } from '@876/projects/service'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { TimeOperations } from '@876/projects/host-contracts/time'

import type { Config } from './config.js'
import { mcpClientIdentity } from './build-info.js'
import { serviceCredential } from './service-credential.js'

/**
 * Projects owns Time configuration; MCP uses only the Projects transport.
 */
export async function getTimeOperatorClient(
  config: Config,
  suppliedClient?: Pick<ProjectsOperatorClient, 'host'>
): Promise<{
  entries: Pick<
    TimeOperations['entries'],
    'list' | 'create' | 'retrieve' | 'update' | 'delete'
  >
} | null> {
  const client =
    suppliedClient ??
    createProjectsServiceClient({
      baseUrl: config.apiUrl,
      client: mcpClientIdentity(),
      credential: serviceCredential(config),
    })
  const configuration = await client.host.timeConfiguration()
  if (configuration.error) {
    const failure = { data: null, error: configuration.error }
    const fail = async () => failure
    return {
      entries: {
        list: fail,
        create: fail,
        retrieve: fail,
        update: fail,
        delete: fail,
      },
    }
  }
  if (!configuration.data.enabled) return null
  return client.host.withContext({ actorUserId: config.defaultUserId ?? 'mcp' })
    .time
}

export function toTimeContext(projectId?: string, issueId?: string) {
  if (!projectId && !issueId) return {}
  if (issueId && projectId)
    return {
      contextService: 'projects',
      contextResource: 'work-item',
      contextId: issueId,
      parentContextResource: 'project',
      parentContextId: projectId,
    } as const
  if (issueId)
    return {
      contextService: 'projects',
      contextResource: 'work-item',
      contextId: issueId,
    } as const
  return {
    contextService: 'projects',
    contextResource: 'project',
    contextId: projectId as string,
    parentContextResource: 'project',
    parentContextId: projectId as string,
  } as const
}

export function unixToDateOnly(value: number): string {
  return new Date(value * 1000).toISOString().slice(0, 10)
}
