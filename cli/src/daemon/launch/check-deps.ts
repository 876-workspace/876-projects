import type { FleetAccount } from '@876/projects'
import {
  SEED_HARNESSES,
  harnessCatalogKey,
} from '@876/projects/ai-catalog/seed'

import type { HostEnvironment } from '../../env.js'
import type { DelegationApi } from '../delegations.js'
import { readFleetStatus } from '../fleet-read.js'
import type { LaunchTarget } from '../launch-target.js'
import {
  checkLocalInstallBeforeLaunch,
  harnessSignInCommand,
  runWorkspaceInstall,
} from '../preflight.js'
import type { CheckedRoute, LaunchCheckDeps } from './check.js'

/** The page a tool is installed from, as the catalog has it. */
export function toolSourceLink(harness: string): string | null {
  const key = harnessCatalogKey(harness)
  const entry = SEED_HARNESSES.find((item) => item.key === key)
  return entry?.documentationUrl ?? entry?.websiteUrl ?? null
}

const TOOL_CODES = new Set(['harness-unavailable', 'no-install'])
const ACCOUNT_CODES = new Set(['auth-required', 'auth-check-failed'])

/** A local install check as a launch check: tool, account or model. */
export function routeCheckFrom(
  result: Awaited<ReturnType<typeof checkLocalInstallBeforeLaunch>>,
  harness: string | undefined
): CheckedRoute | null {
  const name = harness ?? ''
  if (result.ok)
    return name ? { ok: true, harness: name, routeName: name } : null
  const message = result.message ?? 'The launch cannot use this tool.'
  if (result.code && TOOL_CODES.has(result.code)) {
    const link = toolSourceLink(name)
    return { ok: false, code: 'tool', message, ...(link ? { fix: link } : {}) }
  }
  if (result.code && ACCOUNT_CODES.has(result.code)) {
    const command = harnessSignInCommand(name)
    return {
      ok: false,
      code: 'account',
      message,
      ...(command ? { fix: command } : {}),
    }
  }
  return {
    ok: false,
    code: 'model',
    message,
    fix: `eight76 models --harness ${name}`,
  }
}

/** The route this machine would launch, its tool, sign-in and model checked. */
export async function checkLocalRoute(
  env: HostEnvironment,
  cwd: string,
  target: LaunchTarget
): Promise<CheckedRoute | null> {
  if (!target.harness && !target.account) return null
  const result = await checkLocalInstallBeforeLaunch({
    env,
    cwd,
    target,
    checkBinary: Boolean(target.account),
    checkAuth: Boolean(target.account),
    headless: true,
  })
  return routeCheckFrom(result, target.harness ?? target.account)
}

/** The reads of the launch check against 876 Projects and this machine. */
export function launchCheckDeps(input: {
  api: Pick<DelegationApi, 'organizationId' | 'projects'>
  env: HostEnvironment
  cwd: string
  target: LaunchTarget
}): Required<
  Pick<
    LaunchCheckDeps,
    | 'readBrief'
    | 'readIssue'
    | 'checkRoute'
    | 'readFleet'
    | 'queuedLaunches'
    | 'install'
    | 'signInCommand'
  >
> {
  const { api, env, cwd, target } = input
  const org = api.organizationId
  const signal = () => AbortSignal.timeout(5000)
  return {
    readBrief: async (id) => {
      const result = await api.projects.delivery.briefs.context(org, id, {
        signal: signal(),
      })
      if (result.error) {
        if (result.error.code?.endsWith('not-found')) return null
        throw new Error(result.error.message)
      }
      return {
        brief: result.data.brief,
        attempts: (result.data.attempts ?? []).map((attempt) => ({
          executionId: attempt.executionId,
          status: attempt.status,
        })),
      }
    },
    readIssue: async (key) => {
      const result = await api.projects.issues.retrieve(org, key, {
        signal: signal(),
      })
      if (result.error) {
        if (result.error.code?.endsWith('not-found')) return null
        throw new Error(result.error.message)
      }
      return result.data
    },
    checkRoute: () => checkLocalRoute(env, cwd, target),
    readFleet: async () => {
      const result = await readFleetStatus(api)
      if (!result.ok) throw new Error(result.reason)
      return result.fleet
    },
    queuedLaunches: async (parentExecutionId) => {
      const result = await api.projects.agentSessions.list(
        org,
        { parentId: parentExecutionId, state: 'live', limit: 200 },
        { signal: signal() }
      )
      if (result.error) throw new Error(result.error.message)
      return result.data.sessions.filter(
        (session) => session.executionStatus === 'queued'
      ).length
    },
    install: (folder) => runWorkspaceInstall(folder),
    signInCommand: (account: FleetAccount) => {
      const harness = account.installs?.[0]?.harnessKey
      return harness ? harnessSignInCommand(harness) : null
    },
  }
}
