import type { HostEnvironment } from '../../env.js'
import {
  LaunchTargetError,
  resolveLaunchWithSdk,
  type InstallRoute,
} from '../launch-target.js'
import {
  runPreflight,
  runWorkspaceInstall,
  type PreflightResult,
  type RunPreflightOptions,
} from '../preflight.js'

export type RouteResolution =
  | { ok: true; resolved: Awaited<ReturnType<typeof resolveLaunchWithSdk>> }
  | { ok: false; code: string; error: string }

/** Resolves the launch route and effort; a refused target becomes a typed failure. */
export async function resolveLaunchRoute(
  ...args: Parameters<typeof resolveLaunchWithSdk>
): Promise<RouteResolution> {
  try {
    return { ok: true, resolved: await resolveLaunchWithSdk(...args) }
  } catch (error) {
    if (!(error instanceof LaunchTargetError)) throw error
    return { ok: false, code: error.code, error: error.message }
  }
}

/**
 * Checks the model, harness binary, login and workspace install. A workspace
 * that is not installed is installed once, when allowed, and checked again.
 */
export async function runLaunchPreflight(
  options: RunPreflightOptions,
  install: { cwd: string; allowed: boolean | undefined }
): Promise<PreflightResult> {
  const preflight = await runPreflight(options)
  if (
    !preflight.ok &&
    preflight.code === 'workspace-not-installed' &&
    install.allowed &&
    (await runWorkspaceInstall(install.cwd)).ok
  )
    return await runPreflight(options)
  return preflight
}

/**
 * Re-checks the workspace install on the chosen route when the first check
 * was skipped. Returns the failure, or null when the workspace is ready.
 */
export async function recheckWorkspaceInstall(params: {
  route: InstallRoute
  routeName: string
  cwd: string
  env: HostEnvironment
  probes: RunPreflightOptions['probes']
  install: boolean | undefined
}): Promise<PreflightResult | null> {
  const { install, ...options } = params
  const check = await runPreflight({ ...options, skipMcp: true })
  if (check.ok) return null
  if (
    check.code === 'workspace-not-installed' &&
    install &&
    (await runWorkspaceInstall(params.cwd)).ok
  )
    return null
  return check
}
