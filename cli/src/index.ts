export {
  CANONICAL_PROJECTS_MCP,
  PROJECTS_MCP_SERVER_NAME,
} from './canonical.js'
export type { CanonicalMcpServer } from './canonical.js'
export { hostEnvironmentFromProcess } from './env.js'
export type { HostEnvironment } from './env.js'
export type {
  HarnessAdapter,
  HarnessDetection,
  HarnessId,
  HarnessMcpState,
} from './harness.js'
export { discoverHarnesses } from './harnesses/index.js'
export { HARNESS_ADAPTERS } from './harnesses/adapters.js'
export { registryPath, syncAllHarnesses, syncHarness } from './sync.js'
export type {
  HarnessSyncResult,
  SyncAction,
  SyncOptions,
  SyncSummary,
} from './sync.js'
export { buildChildEnv } from './daemon/child-env.js'
export { defaultSpawn, launchAgent, runLaunchPreflight } from './launch.js'
export type {
  LaunchOutcome,
  LaunchRequest,
  PreflightResult,
  PreflightStep,
  SpawnFn,
  SpawnResult,
  TrackedLaunch,
} from './launch.js'
export {
  createLaunchProjectsClient,
  resolveLaunchProjectsConfig,
} from './projects.js'
export type {
  LaunchExecutionInput,
  LaunchExecutionUpdate,
  LaunchProjectsClient,
  LaunchProjectsConfig,
  LaunchTokenInput,
} from './projects.js'
export { buildOtlpEnv, describeHarnessTelemetry } from './telemetry.js'
export type { HarnessTelemetry, HarnessTelemetryMethod } from './telemetry.js'
export {
  DEFAULT_CLIENT_ID,
  discoverConnectEndpoints,
  exchangeAuthorizationCode,
  refreshTokens,
  requestDeviceAuthorization,
  type ConnectDiscovery,
  type ConnectEndpoints,
  type ConnectContext,
  type TokenSet,
} from './integration/connect-oauth.js'
export { readConnectAccessToken } from './integration/credentials.js'
export { commandAgentDelegate, commandAgentDispatch } from './cli.js'
export type {
  ConnectSession,
  ConnectTokens,
  CredentialFile,
} from './integration/credentials.js'
export { createConnectServiceCredential } from './integration/credentials.js'
export { daemonEntryOf } from './daemon/hook.js'
export { buildNativeWorkerCommand } from './native-worker-command.js'
export type {
  NativeWorkerCommandInput,
  NativeWorkerTarget,
} from './native-worker-command.js'
