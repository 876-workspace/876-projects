import type { LiveAgent } from '@876/projects'
import type { HostEnvironment } from './env.js'
import {
  resolveDelegationApi,
  type DelegationApi,
} from './daemon/delegations.js'

export const LIVE_USAGE =
  'Usage: eight76 live [--team] [--machine <machineId>] [--json]'

type LiveApi = {
  organizationId: string
  projects: {
    agentSessions: Pick<DelegationApi['projects']['agentSessions'], 'live'>
  }
}

/** One line per agent, workers indented under their orchestrator. */
export function formatLiveLines(
  agents: readonly LiveAgent[],
  depth = 0
): string[] {
  return agents.flatMap((agent) => {
    const runs = [
      agent.harness ?? 'unknown harness',
      agent.model,
      agent.effort,
      agent.account ? `account ${agent.account}` : null,
      agent.machineId ? `on ${agent.machineId}` : null,
      agent.runtime ? agent.runtime.provider : null,
    ].filter(Boolean)
    const work = agent.issueKey ?? agent.brief?.title ?? agent.title
    const line = `${'  '.repeat(depth)}${agent.role} ${agent.executionId} ${agent.state} ${work} [${runs.join(', ')}]`
    return [line, ...formatLiveLines(agent.workers, depth + 1)]
  })
}

/** `eight76 live`: the live view's rows, the same ones the web page shows. */
export async function commandLive(
  env: HostEnvironment,
  out: { log(message: string): void },
  args: string[],
  deps: { api?: LiveApi | null } = {}
): Promise<number> {
  const machineIndex = args.indexOf('--machine')
  const machine = machineIndex >= 0 ? args[machineIndex + 1] : undefined
  if (
    (machineIndex >= 0 && (!machine || machine.startsWith('--'))) ||
    args.some(
      (arg, index) =>
        arg.startsWith('--') &&
        !['--team', '--json', '--machine'].includes(arg) &&
        (machineIndex < 0 || index !== machineIndex + 1)
    )
  ) {
    out.log(LIVE_USAGE)
    return 2
  }
  const api =
    deps.api === undefined
      ? await resolveDelegationApi(env.homeDir).catch(() => null)
      : deps.api
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }
  const result = await api.projects.agentSessions.live(
    api.organizationId,
    {
      ...(args.includes('--team') ? { scope: 'team' as const } : {}),
      ...(machine ? { machine } : {}),
    },
    { signal: AbortSignal.timeout(10_000) }
  )
  if (result.error || !result.data) {
    out.log(
      `Could not read the live view: ${result.error?.message ?? 'no data'}.`
    )
    return 1
  }
  if (args.includes('--json')) {
    out.log(JSON.stringify(result.data.data, null, 2))
    return 0
  }
  const lines = formatLiveLines(result.data.data)
  out.log(lines.length ? lines.join('\n') : 'No agents running.')
  return 0
}
