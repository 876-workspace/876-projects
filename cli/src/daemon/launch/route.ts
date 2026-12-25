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
import {
  describeInstallCommand,
  packageInstallCommand,
  type PackageStep,
} from './packages.js'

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

/** How a launch handles the folder's packages, from its type and the setting. */
export type LaunchPackages = {
  cwd: string
  step: PackageStep
  typeName: string
  lockDir?: string
  executionId?: string
}

/**
 * Applies the package step to a folder without packages: installs them,
 * refuses with the command to run, or starts with a warning.
 */
async function handleMissingPackages(
  packages: LaunchPackages,
  check: PreflightResult,
  recheck: () => Promise<PreflightResult>
): Promise<PreflightResult> {
  if (packages.step === 'install') {
    const installed = await runWorkspaceInstall(packages.cwd, {
      ...(packages.lockDir ? { lockDir: packages.lockDir } : {}),
      ...(packages.executionId ? { executionId: packages.executionId } : {}),
    })
    if (!installed.ok)
      return {
        ok: false,
        code: 'workspace-not-installed',
        message:
          `Packages could not be installed, so the ${packages.typeName} was not started. ${installed.error ?? ''}`.trim(),
        details: { cwd: packages.cwd },
      }
    return recheck()
  }
  if (packages.step === 'ask') {
    const command = packageInstallCommand(packages.cwd)
    return {
      ...check,
      message: `The ${packages.typeName} needs packages and ${packages.cwd} has none. Launch again with --install${command.ok ? `, or run ${describeInstallCommand(command.command)} there` : ''}.`,
    }
  }
  const started = await recheck()
  return started.ok
    ? {
        ...started,
        warning: [
          started.warning,
          `Started without packages: ${packages.cwd} has none installed.`,
        ]
          .filter(Boolean)
          .join(' '),
      }
    : started
}

/**
 * Checks the model, harness binary, login and workspace install. A type that
 * needs packages and finds none follows its package step.
 */
export async function runLaunchPreflight(
  options: RunPreflightOptions,
  packages: LaunchPackages
): Promise<PreflightResult> {
  const preflight = await runPreflight({
    ...options,
    skipWorkspaceInstallCheck:
      options.skipWorkspaceInstallCheck || packages.step === 'none',
  })
  if (!preflight.ok && preflight.code === 'workspace-not-installed')
    return handleMissingPackages(packages, preflight, () =>
      runPreflight({ ...options, skipWorkspaceInstallCheck: true })
    )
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
  packages: LaunchPackages
}): Promise<PreflightResult | null> {
  const { packages, ...options } = params
  if (packages.step === 'none') return null
  const check = await runPreflight({ ...options, skipMcp: true })
  if (check.ok) return null
  if (check.code !== 'workspace-not-installed') return check
  const handled = await handleMissingPackages(packages, check, async () => ({
    ok: true,
  }))
  return handled.ok && !handled.warning ? null : handled
}
