import type { HostEnvironment } from '../env.js'
import { resolveCallingExecutionId } from './commands.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'

export type ReparentOutput = { log: (message: string) => void }

export type ReparentDeps = {
  api?: Pick<DelegationApi, 'organizationId' | 'projects'> | null
  callingExecutionId?: (explicit?: string) => Promise<string | null>
}

const USAGE =
  'Usage: eight76 reparent <executionId> [--parent <executionId> | --independent] [--json]'

/**
 * `eight76 reparent <executionId> [--parent <id> | --independent]`: moves a
 * running worker under the right orchestrator, or with --independent it and its
 * own workers to the top level. Without either the new parent is the calling
 * session (the same resolution `eight76 run` uses). The API owner-checks it:
 * your own credentials only, live sessions of one project, no cycles.
 */
export async function commandReparent(
  env: HostEnvironment,
  out: ReparentOutput,
  args: string[],
  deps: ReparentDeps = {}
): Promise<number> {
  const json = args.includes('--json')
  const independent = args.includes('--independent')
  const parentIndex = args.indexOf('--parent')
  const explicitParent =
    parentIndex >= 0 ? args[parentIndex + 1]?.trim() || undefined : undefined
  const executionId = args.find(
    (arg, index) =>
      !arg.startsWith('--') && (parentIndex < 0 || index !== parentIndex + 1)
  )
  if (!executionId || (parentIndex >= 0 && (!explicitParent || independent))) {
    out.log(USAGE)
    return 2
  }
  const fail = (message: string, code = 1) => {
    out.log(
      json
        ? JSON.stringify({ ok: false, executionId, error: message })
        : message
    )
    return code
  }
  const parentId = independent
    ? null
    : await (
        deps.callingExecutionId ??
        ((explicit?: string) =>
          resolveCallingExecutionId(env.homeDir, explicit))
      )(explicitParent)
  if (!independent && !parentId)
    return fail(
      'No calling session found: pass --parent <executionId> or start your session first.',
      2
    )
  if (parentId === executionId)
    return fail('A session cannot be its own parent.', 2)
  const api =
    deps.api === undefined ? await resolveDelegationApi(env.homeDir) : deps.api
  if (!api) return fail('No credentials: run eight76 login or connect first.')
  const result = await api.projects.agentSessions.update(
    api.organizationId,
    executionId,
    { parentId }
  )
  if (result.error) return fail(`Error: ${result.error.message}`)
  out.log(
    json
      ? JSON.stringify({ ok: true, executionId, parentExecutionId: parentId })
      : parentId
        ? `${executionId} now runs under ${parentId}.`
        : // TODO(guidance): confirmation of a move to the top level.
          `${executionId} now runs at the top level.`
  )
  return 0
}
