import { installEnvFileValues } from './install-env-file.js'
import type { InstallRoute } from './launch-target.js'

/**
 * Trusted Claude launches require an explicit root sandbox setting.
 * Standard access does not add the trusted-mode switch and needs no override. The daemon never
 * relies on IS_SANDBOX inherited from the shell that started it.
 */
export const ROOT_SANDBOX_ENV = 'IS_SANDBOX'

export const ROOT_REFUSAL_PATTERN = /cannot be used with root\/sudo/i

type SandboxRoute = Pick<
  InstallRoute,
  'harness' | 'rootSandbox' | 'env' | 'access' | 'envFile'
>

export function runningAsRoot(): boolean {
  return typeof process.getuid === 'function' && process.getuid() === 0
}

/** Whether a headless launch of this route hits Claude's root refusal. */
export function needsRootSandbox(
  route: Pick<InstallRoute, 'harness' | 'access'>,
  isRoot: boolean = runningAsRoot()
): boolean {
  return isRoot && route.harness === 'claude' && route.access !== 'standard'
}

/** The setting is present: `rootSandbox: true`, or IS_SANDBOX=1 in the route env. */
export function rootSandboxSet(route: SandboxRoute): boolean {
  return route.rootSandbox === true || route.env?.[ROOT_SANDBOX_ENV] === '1'
}

/** A fail-fast message, or null when the launch can proceed. */
export function rootSandboxFailure(
  route: SandboxRoute,
  routeName: string,
  isRoot: boolean = runningAsRoot()
): string | null {
  if (!needsRootSandbox(route, isRoot) || rootSandboxSet(route)) return null
  return `Route ${routeName} launches Claude trusted (--dangerously-skip-permissions) as root, which Claude Code refuses ("cannot be used with root/sudo privileges") unless IS_SANDBOX=1 is set. Set "rootSandbox": true on the install in ~/.876/accounts.json, then retry.`
}

/**
 * The route env a headless worker gets: the install's env file values, its
 * env, and IS_SANDBOX=1 when required. Throws when the env file is unsafe.
 */
export function headlessInstallEnv(
  route: SandboxRoute,
  isRoot: boolean = runningAsRoot()
): Record<string, string> {
  const env = { ...installEnvFileValues(route), ...(route.env ?? {}) }
  if (route.access === 'standard') delete env[ROOT_SANDBOX_ENV]
  if (needsRootSandbox(route, isRoot) && route.rootSandbox === true)
    env[ROOT_SANDBOX_ENV] = '1'
  return env
}
