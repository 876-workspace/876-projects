import type { LaunchProfileEntry } from './profiles.js'

/**
 * Claude Code refuses --dangerously-skip-permissions as root unless
 * IS_SANDBOX=1 is set. Headless Claude launches are always trusted, so a root
 * install needs the profile's explicit `rootSandbox: true`. The daemon never
 * relies on IS_SANDBOX inherited from the shell that started it.
 */
export const ROOT_SANDBOX_ENV = 'IS_SANDBOX'

export const ROOT_REFUSAL_PATTERN = /cannot be used with root\/sudo/i

type SandboxProfile = Pick<LaunchProfileEntry, 'harness' | 'rootSandbox' | 'env'>

export function runningAsRoot(): boolean {
  return typeof process.getuid === 'function' && process.getuid() === 0
}

/** Whether a headless launch of this profile hits Claude's root refusal. */
export function needsRootSandbox(
  profile: Pick<LaunchProfileEntry, 'harness'>,
  isRoot: boolean = runningAsRoot()
): boolean {
  return isRoot && profile.harness === 'claude'
}

/** The setting is present: `rootSandbox: true`, or IS_SANDBOX=1 in the profile env. */
export function rootSandboxSet(profile: SandboxProfile): boolean {
  return profile.rootSandbox === true || profile.env?.[ROOT_SANDBOX_ENV] === '1'
}

/** A fail-fast message, or null when the launch can proceed. */
export function rootSandboxFailure(
  profile: SandboxProfile,
  profileName: string,
  isRoot: boolean = runningAsRoot()
): string | null {
  if (!needsRootSandbox(profile, isRoot) || rootSandboxSet(profile)) return null
  return `Profile ${profileName} launches Claude trusted (--dangerously-skip-permissions) as root, which Claude Code refuses ("cannot be used with root/sudo privileges") unless IS_SANDBOX=1 is set. Set "rootSandbox": true on the profile in ~/.876/profiles.json (or add it with eight76 profiles add --root-sandbox), then retry.`
}

/** The profile env a headless worker gets, with IS_SANDBOX=1 when required. */
export function headlessProfileEnv(
  profile: SandboxProfile,
  isRoot: boolean = runningAsRoot()
): Record<string, string> {
  const env = { ...(profile.env ?? {}) }
  if (needsRootSandbox(profile, isRoot) && profile.rootSandbox === true)
    env[ROOT_SANDBOX_ENV] = '1'
  return env
}
