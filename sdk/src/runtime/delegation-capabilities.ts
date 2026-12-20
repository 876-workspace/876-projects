/**
 * What a delegation runtime can do, derived from what the installed runtime
 * reports. It is a fact about the code path, not documentation: a capability is
 * true only when the launcher has a wired path for it on that runtime.
 *
 * The record carries no version field. The version is an input to the probe.
 */

export type RuntimeKind = 'process' | 't3' | 'rex'

/** What a runtime reports about itself. `rex` reports a version and API revision. */
export type RuntimeProbe = {
  kind: RuntimeKind | (string & {})
  /** Semantic version the runtime reports, such as `1.0.1`. */
  version?: string | null
  /** API revision the runtime reports. */
  apiRevision?: number | null
  /** Whether the runtime answered its last health check. Defaults to true. */
  healthy?: boolean
}

export type RuntimeDelegationCapabilities = {
  /** The probe matched a runtime the launcher can start workers on. */
  supported: boolean
  /** Execution: launch, cancel, limits. */
  launch: boolean
  cancel: boolean
  maxRuntime: boolean
  memoryCap: boolean
  /** Environment: the worker gets its env through a private file that is removed. */
  privateEnvFile: boolean
  isolatedWorktree: boolean
  /** Coordination: the launcher queue, slots and fleet board gate the launch. */
  queueAdmission: boolean
  /** Recovery. */
  restartAttempts: boolean
  orphanSweep: boolean
  bindingRetry: boolean
  /** Evidence. */
  exitStatus: boolean
  heartbeat: boolean
  /** Interaction. */
  followUpMessages: boolean
  attach: boolean
  /** Longest runtime the runtime enforces, or null when it enforces none. */
  maxRuntimeLimitMs: number | null
}

/** The `rex` versions and API revision the launcher is built against. */
export const SUPPORTED_REX_VERSION = /^1\.0\.\d+$/
export const SUPPORTED_REX_API_REVISION = 31

const NONE: RuntimeDelegationCapabilities = {
  supported: false,
  launch: false,
  cancel: false,
  maxRuntime: false,
  memoryCap: false,
  privateEnvFile: false,
  isolatedWorktree: false,
  queueAdmission: false,
  restartAttempts: false,
  orphanSweep: false,
  bindingRetry: false,
  exitStatus: false,
  heartbeat: false,
  followUpMessages: false,
  attach: false,
  maxRuntimeLimitMs: null,
}

/** The direct process runtime: the launcher's engine owns every capability. */
const PROCESS: RuntimeDelegationCapabilities = {
  ...NONE,
  supported: true,
  launch: true,
  cancel: true,
  maxRuntime: true,
  maxRuntimeLimitMs: 86_400_000,
  memoryCap: true,
  isolatedWorktree: true,
  queueAdmission: true,
  orphanSweep: true,
  exitStatus: true,
  heartbeat: true,
}

/**
 * Rex hosts the process and reports exit and liveness through the forwarder.
 * The forwarder also enforces runtime deadlines. Queue admission remains unwired.
 */
const REX: RuntimeDelegationCapabilities = {
  ...NONE,
  supported: true,
  launch: true,
  cancel: true,
  maxRuntime: true,
  maxRuntimeLimitMs: PROCESS.maxRuntimeLimitMs,
  memoryCap: true,
  privateEnvFile: true,
  isolatedWorktree: true,
  restartAttempts: true,
  orphanSweep: true,
  bindingRetry: true,
  exitStatus: true,
  heartbeat: true,
}

/** T3 owns the thread; the launcher can launch and cancel it. No runtime has a follow-up path. */
const T3: RuntimeDelegationCapabilities = {
  ...NONE,
  supported: true,
  launch: true,
  cancel: true,
  isolatedWorktree: true,
}

function supportedRex(probe: RuntimeProbe): boolean {
  return (
    typeof probe.version === 'string' &&
    SUPPORTED_REX_VERSION.test(probe.version) &&
    probe.apiRevision === SUPPORTED_REX_API_REVISION
  )
}

/**
 * Derives the delegation capabilities of the installed runtime from its probe.
 * An unknown, unhealthy or unsupported runtime has none.
 */
export function readRuntimeDelegationCapabilities(
  runtime: RuntimeProbe | null | undefined
): RuntimeDelegationCapabilities {
  if (!runtime || runtime.healthy === false) return { ...NONE }
  switch (runtime.kind) {
    case 'process':
      return { ...PROCESS }
    case 't3':
      return { ...T3 }
    case 'rex':
      return supportedRex(runtime) ? { ...REX } : { ...NONE }
    default:
      return { ...NONE }
  }
}
