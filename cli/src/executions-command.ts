import { describeExecution } from '@876/projects'
import type { CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'
import { resolveDelegationApi } from './daemon/delegations.js'

const USAGE = 'Usage: eight76 executions show|report <executionId> [--json]'

type ExecutionsApi = Pick<
  NonNullable<Awaited<ReturnType<typeof resolveDelegationApi>>>,
  'organizationId' | 'projects'
>

/** The last report of an Execution, with its recorded checks and changed files. */
async function printReport(
  api: ExecutionsApi,
  out: CliOutput,
  id: string,
  json: boolean
): Promise<number> {
  const fail = (message: string) => {
    out.log(`Could not read the report of Execution ${id}: ${message}`)
    return 1
  }
  // Reports come newest first.
  const reports = await api.projects.delivery.executions.reports.list(
    api.organizationId,
    id,
    { limit: 1 }
  )
  if (reports.error) return fail(reports.error.message)
  const report = reports.data.data[0]
  if (!report) {
    out.log(`Execution ${id} has no report.`)
    return 1
  }
  const session = await api.projects.agentSessions.retrieve(
    api.organizationId,
    id
  )
  if (session.error) return fail(session.error.message)
  const verifications = await api.projects.delivery.verifications.list(
    api.organizationId,
    session.data.runId
  )
  if (verifications.error) return fail(verifications.error.message)
  const checks = verifications.data.data.filter(
    (check) => check.executionId === id
  )
  const changedPaths = session.data.changedPaths ?? []
  if (json) {
    out.log(JSON.stringify({ report, checks, changedPaths }, null, 2))
    return 0
  }
  out.log(report.title)
  out.log(`Result: ${report.result ?? 'none'} (${report.status})`)
  out.log('')
  out.log(report.bodyMarkdown)
  out.log('')
  out.log(checks.length ? 'Checks:' : 'Checks: none recorded')
  for (const check of checks)
    out.log(
      `  ${check.status} ${check.name}${check.command ? `: ${check.command}` : ''}`
    )
  out.log(
    changedPaths.length ? 'Changed files:' : 'Changed files: none recorded'
  )
  for (const path of changedPaths) out.log(`  ${path}`)
  return 0
}

/**
 * `eight76 executions show <id>`: one Execution's state, binding, parent, end
 * reason and report. `report <id>`: its last report in full.
 */
export async function commandExecutions(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  resolveApi: (homeDir: string) => Promise<ExecutionsApi | null> = resolveDelegationApi
): Promise<number> {
  const [command, ...rest] = args
  const id = rest.find((arg) => !arg.startsWith('-'))
  if ((command !== 'show' && command !== 'report') || !id) {
    out.log(USAGE)
    return 2
  }
  const api = await resolveApi(env.homeDir)
  if (!api) {
    out.log('Projects credentials unavailable. Run eight76 login.')
    return 1
  }
  if (command === 'report')
    return printReport(api, out, id, rest.includes('--json'))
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
