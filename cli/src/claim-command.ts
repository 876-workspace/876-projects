import { readFleetContext, formatFleetContext } from './fleet-context.js'
import type { ClaimOrCreateInput } from '@876/projects'
import { fingerprintFromText } from '@876/projects/defect-fingerprint'
import {
  createDaemonClient,
  daemonPaths,
  DAEMON_MAX_WAIT_MS,
} from '@876/projects/agent-daemon'
import type { HostEnvironment } from './env.js'
import { claimContext } from './claim-context.js'
import { resolveCallingExecutionId } from './daemon/commands.js'
import { resolveDelegationApi, type DelegationApi } from './daemon/delegations.js'
import { readProjectManifest } from './project-manifest.js'

type Out = { log(message: string): void }

const flag = (args: string[], name: string) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const flags = (args: string[], name: string) =>
  args.flatMap((arg, index) => (arg === name && args[index + 1] ? [args[index + 1]!] : []))

const USAGE =
  'Usage: eight76 claim --fingerprint-from <command|test id|error text> --title <text> --finding <owned-defect|operational|unverified> [--scope <glob>…] [--evidence <text>] [--project <key>] [--join] [--json]'

function parseFinding(
  raw: string | undefined
): ClaimOrCreateInput['finding'] | null {
  switch (raw) {
    case 'owned-defect':
      return 'owned_defect'
    case 'operational':
      return 'operational'
    case 'unverified':
      return 'unverified'
    default:
      return null
  }
}

export type ClaimDeps = {
  api?: DelegationApi | null
  sessionId?: string | null
  context?: { machineId?: string; repository?: string; branch?: string }
  projectKey?: string | null
}

type RefusedError = {
  code: string
  message: string
  details?: unknown
}

/** One line for a refused claim: the Issue, who holds it, and how to wait. */
export function heldLine(error: RefusedError): string {
  const details = (error.details ?? {}) as {
    issue?: { identifier?: string }
    holder?: { label?: string }
  }
  const issue = details.issue?.identifier
  if (error.code === 'ISSUE_CLAIMED' && issue)
    return `held ${issue} by ${details.holder?.label ?? 'another session'}; wait with: eight76 wait --issue ${issue}, or join with --join`
  return `Error [${error.code}]: ${error.message}`
}

/** `eight76 claim`: claims the open Issue for this failure, or creates and claims one. */
export async function commandClaim(
  env: HostEnvironment,
  out: Out,
  args: string[],
  deps: ClaimDeps = {}
): Promise<number> {
  const source = flag(args, '--fingerprint-from')
  const title = flag(args, '--title')
  const finding = parseFinding(flag(args, '--finding'))
  const json = args.includes('--json')
  if (!source?.trim() || !title?.trim() || !finding) {
    out.log(USAGE)
    return 2
  }
  const cwd = flag(args, '--cwd') ?? process.cwd()
  const api =
    deps.api !== undefined ? deps.api : await resolveDelegationApi(env.homeDir)
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }
  const sessionId =
    deps.sessionId !== undefined
      ? deps.sessionId
      : await resolveCallingExecutionId(env.homeDir, flag(args, '--session'))
  if (!sessionId) {
    out.log('No current session: pass --session <executionId>.')
    return 1
  }
  const context = deps.context ?? (await claimContext(env.homeDir, cwd))
  if (!context.repository) {
    out.log('Not in a git repository with an origin remote, so nothing to claim.')
    return 1
  }
  const manifest = deps.projectKey === undefined ? readProjectManifest(cwd) : null
  const projectKey =
    flag(args, '--project') ??
    deps.projectKey ??
    (manifest?.status === 'ok' ? manifest.manifest.project : undefined)
  if (!projectKey) {
    out.log('No project: pass --project <key> or run inside an enrolled repository.')
    return 1
  }
  const fingerprint = fingerprintFromText(context.repository, source)
  const evidence =
    flag(args, '--evidence') ??
    source.split('\n').find((line) => line.trim())?.trim().slice(0, 300) ??
    title
  const result = await api.projects.agentSessions.claimOrCreate(
    api.organizationId,
    {
      sessionId,
      projectKey,
      fingerprint: fingerprint.hash,
      normalized: fingerprint.normalized,
      title: title.trim(),
      finding,
      scope: flags(args, '--scope'),
      evidence,
      ...(args.includes('--join') ? { join: true } : {}),
      repository: context.repository,
      ...(context.branch ? { branch: context.branch } : {}),
      ...(context.machineId ? { machineId: context.machineId } : {}),
    }
  )
  if (result.error) {
    const line = heldLine(result.error as RefusedError)
    out.log(
      json
        ? JSON.stringify({ ok: false, code: result.error.code, line })
        : line
    )
    return 1
  }
  const line = `${result.data.line} (${fingerprint.hash})`
  out.log(
    json
      ? JSON.stringify({ ok: true, ...result.data, fingerprint: fingerprint.hash })
      : line
  )
  return 0
}

export type WaitIssueDeps = {
  call?: (
    issue: string,
    timeoutMs: number
  ) => Promise<{ released: boolean; line: string }>
}

/**
 * `eight76 wait --issue <key>`: blocks until the Issue has no live claim. The
 * daemon holds the call open and wakes on index changes, so there is no
 * polling here: the loop only renews the daemon's own maximum wait.
 */
export async function commandWaitIssue(
  env: HostEnvironment,
  out: Out,
  args: string[],
  deps: WaitIssueDeps = {}
): Promise<number> {
  const issue = flag(args, '--issue')
  if (!issue) {
    out.log('Usage: eight76 wait --issue <key> [--timeout <ms>]')
    return 2
  }
  const rawTimeout = flag(args, '--timeout')
  const timeoutMs = rawTimeout !== undefined ? Number(rawTimeout) : 30 * 60_000
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    out.log('Invalid --timeout: pass a non-negative number of milliseconds.')
    return 2
  }
  const client = createDaemonClient(daemonPaths(env.homeDir, process.env).socket)
  const call =
    deps.call ??
    ((key: string, slice: number) =>
      client.call('claims.wait', { issue: key, timeoutMs: slice }, slice + 2000))
  const printResult = async (line: string, released: boolean) => {
    const fleetContext = await readFleetContext(await resolveDelegationApi(env.homeDir).catch(() => null))
    out.log(args.includes('--json') ? JSON.stringify({ released, line, fleetContext }) : `${line}\n${formatFleetContext(fleetContext)}`)
  }
  const started = Date.now()
  for (;;) {
    const slice = Math.min(
      DAEMON_MAX_WAIT_MS,
      Math.max(0, timeoutMs - (Date.now() - started))
    )
    let result: { released: boolean; line: string }
    try {
      result = await call(issue, slice)
    } catch {
      out.log('The daemon is not running, so claims cannot be watched.')
      return 1
    }
    if (result.released) {
      await printResult(result.line, true)
      return 0
    }
    if (Date.now() - started >= timeoutMs) {
      await printResult(`${issue} is still claimed after ${Math.round((Date.now() - started) / 1000)}s.`, false)
      return 2
    }
  }
}
