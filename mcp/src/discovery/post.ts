import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from '../config.js'
import { observeLocalProjectSource } from '../project-source-observation.js'
import { runDiscovery } from './index.js'

/**
 * Runs source discovery and posts the contracts it found (D05). Used by
 * docs.init over the whole repository and by docs.check over the
 * containers its changed paths touch. Returns one line for the tool text,
 * or null when there is nothing to say (no git checkout, no package touched).
 * A failure never fails the calling tool.
 */
export async function discoverAndPostContracts(
  client: ProjectsOperatorClient,
  config: Config,
  projectRef: string,
  directory: string,
  options: { changedPaths?: readonly string[] } = {}
): Promise<string | null> {
  try {
    const local = await observeLocalProjectSource(directory)
    const commit = local.observation.vcs?.revision
    if (!commit) return null
    const policy = await client.docs.policy.effective(
      config.organizationId,
      projectRef
    )
    const result = await runDiscovery({
      directory,
      policy: policy.error ? null : policy.data.discovery,
      ...(options.changedPaths ? { changedPaths: options.changedPaths } : {}),
    })
    if (options.changedPaths && result.containers.length === 0) return null
    const posted = await client.docs.upsertContracts(
      config.organizationId,
      projectRef,
      {
        commit,
        entities: result.entities,
        ...(options.changedPaths ? { containers: result.containers } : {}),
      }
    )
    if (posted.error)
      return `contracts: discovered ${result.entities.length}, not stored (${posted.error.message}).`
    const data = posted.data
    return `contracts: ${result.entities.length} discovered; ${data.created} new, ${data.updated} changed, ${data.removed} removed, ${data.relations} relations${data.rejected.length ? `, ${data.rejected.length} refused` : ''}; ${result.unmatched.methods.length} SDK methods unmatched.`
  } catch (error) {
    return `contracts: discovery failed (${error instanceof Error ? error.message : 'unknown error'}).`
  }
}
