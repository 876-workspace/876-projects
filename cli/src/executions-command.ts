import { describeExecution } from '@876/projects'
import type { CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'
import { resolveDelegationApi } from './daemon/delegations.js'

const USAGE = 'Usage: eight76 executions show <executionId> [--json]'

type ExecutionsApi = Pick<
  NonNullable<Awaited<ReturnType<typeof resolveDelegationApi>>>,
  'organizationId' | 'projects'
>

/** `eight76 executions show <id>`: one Execution's state, binding, parent, end reason and report. */
export async function commandExecutions(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  resolveApi: (homeDir: string) => Promise<ExecutionsApi | null> = resolveDelegationApi
): Promise<number> {
  const [command, ...rest] = args
  const id = rest.find((arg) => !arg.startsWith('-'))
  if (command !== 'show' || !id) {
    out.log(USAGE)
    return 2
  }
  const api = await resolveApi(env.homeDir)
  if (!api) {
    out.log('Projects credentials unavailable. Run eight76 login.')
    return 1
  }
  const result = await api.projects.agentSessions.retrieve(
    api.organizationId,
    id
  )
  if (result.error) {
    out.log(`Could not read Execution ${id}: ${result.error.message}`)
    return 1
  }
  if (rest.includes('--json')) {
    const { children: _children, ...execution } = result.data
    out.log(JSON.stringify(execution, null, 2))
  } else for (const line of describeExecution(result.data)) out.log(line)
  return 0
}
