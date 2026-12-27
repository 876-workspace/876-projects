import { resolve } from 'node:path'

import { daemonPaths } from '@876/projects/agent-daemon'

import {
  codexMcpServerMissing,
  forwardCodexMcpEnv,
} from '../../harnesses/command.js'
import { buildChildEnv } from '../child-env.js'
import { nonInteractiveGitEnv } from '../git-env.js'
import type { InstallRoute } from '../launch-target.js'
import { headlessInstallEnv, ROOT_SANDBOX_ENV } from '../root-sandbox.js'

export type WorkerEnvParams = {
  executionId: string
  runId: string
  briefId: string
  organizationId: string
  assignedIssueId?: string | null
  delegationToken: string
  /** Projects API base URL from the stored credentials, when known. */
  apiBaseUrl: string | undefined
  cwd: string
  route: InstallRoute
  homeDir: string
  env?: Record<string, string | undefined>
}

/** The `PROJECTS_*` variables a worker uses to reach its Execution. */
export function workerInjection(
  params: WorkerEnvParams
): Record<string, string> {
  const { route, homeDir, env } = params
  const hasCustomHome = Boolean(
    route.env?.HOME && resolve(route.env.HOME) !== resolve(homeDir)
  )
  return {
    PROJECTS_EXECUTION_ID: params.executionId,
    PROJECTS_DELEGATION_TOKEN: params.delegationToken,
    PROJECTS_RUN_ID: params.runId,
    PROJECTS_BRIEF_ID: params.briefId,
    PROJECTS_ORGANIZATION_ID: params.organizationId,
    ...(params.apiBaseUrl ? { PROJECTS_API_URL: params.apiBaseUrl } : {}),
    ...(params.assignedIssueId
      ? { PROJECTS_ISSUE_ID: params.assignedIssueId }
      : {}),
    ...(hasCustomHome && !route.env?.PROJECTS_DAEMON_DIR
      ? { PROJECTS_DAEMON_DIR: daemonPaths(homeDir, env).dir }
      : {}),
    INIT_CWD: params.cwd,
  }
}

/** The worker's injected variables and the sanitized environment built from them. */
export function buildWorkerEnv(params: WorkerEnvParams): {
  injection: Record<string, string>
  childEnv: ReturnType<typeof buildChildEnv>
} {
  const { route, env } = params
  const injection = workerInjection(params)
  const childEnv = buildChildEnv(
    nonInteractiveGitEnv(env ?? process.env),
    injection,
    headlessInstallEnv(route)
  )
  if (route.access === 'standard') delete childEnv.env[ROOT_SANDBOX_ENV]
  return { injection, childEnv }
}

/** Lets a Codex MCP server read the injected variables. */
export function forwardInjectedEnv(
  command: readonly string[],
  injection: Record<string, string>,
  env: Readonly<Record<string, string | undefined>>
): string[] {
  return forwardCodexMcpEnv(
    command,
    Object.keys(injection),
    codexMcpServerMissing(env)
  )
}
