import type { HostEnvironment } from '../env.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'

export type ReparentOutput = { log: (message: string) => void }

export type ReparentDeps = {
  api?: Pick<DelegationApi, 'organizationId' | 'projects'> | null
}

const USAGE =
  'Usage: eight76 reparent <executionId> (--parent <executionId> | --root) [--json]'

type ReparentArgs = {
  executionId: string
  /** Null moves the session to the top level. */
  parentId: string | null
  json: boolean
}

function parseReparentArgs(
  args: string[]
): ReparentArgs | { error: string | null } {
  let executionId: string | undefined
  let parentId: string | null | undefined
  let json = false
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!
    if (arg === '--json') json = true
    else if (arg === '--root') {
      if (parentId !== undefined) return { error: null }
      parentId = null
    } else if (arg === '--parent') {
      const value = args[++index]?.trim()
      if (!value || value.startsWith('--') || parentId !== undefined)
        return { error: null }
      parentId = value
    } else if (arg.startsWith('-'))
      return { error: `Unknown option ${arg} for reparent.` }
    else if (executionId) return { error: `Unexpected argument ${arg}.` }
    else executionId = arg
  }
  if (!executionId || parentId === undefined) return { error: null }
  return { executionId, parentId, json }
}

/**
 * `eight76 reparent <executionId> (--parent <id> | --root)`: moves a running
 * session under another one, or with --root it and its own workers to the top
 * level. The API owner-checks it: your own credentials only, live sessions, no
 * cycles, and write access to both projects when the parent is on another one.
 */
export async function commandReparent(
  env: HostEnvironment,
  out: ReparentOutput,
  args: string[],
  deps: ReparentDeps = {}
): Promise<number> {
  const parsed = parseReparentArgs(args)
  if ('error' in parsed) {
    if (parsed.error) out.log(parsed.error)
    out.log(USAGE)
    return 2
  }
  const { executionId, parentId, json } = parsed
  const fail = (message: string, code = 1) => {
    out.log(
      json
        ? JSON.stringify({ ok: false, executionId, error: message })
        : message
    )
    return code
  }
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
  // The parent the API stored, which is what the session now runs under.
  const stored = result.data.parentId ?? null
  if (stored !== parentId)
    return fail(
      stored
        ? `The API kept ${executionId} under ${stored}, not ${parentId ?? 'the top level'}.`
        : `The API moved ${executionId} to the top level, not under ${parentId}.`
    )
  out.log(
    json
      ? JSON.stringify({ ok: true, executionId, parentExecutionId: stored })
      : stored
        ? `${executionId} now runs under ${stored}.`
        : `${executionId} now runs at the top level.`
  )
  return 0
}
