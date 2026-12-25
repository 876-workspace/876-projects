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
export { OFFLINE_EXECUTION_ENV } from './daemon/child-env.js'
export { readOfflineExecution } from './daemon/offline-executions.js'
export { createLaunchProjectsClient } from './projects.js'
export type {
  LaunchProjectsClient,
  LaunchProjectsConfig,
  LaunchTokenInput,
} from './projects.js'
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
export {
  credentialsPath,
  readConnectAccessToken,
  readCredentialsFile,
} from './integration/credentials.js'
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
export {
  PROJECT_MANIFEST_DIR,
  PROJECT_MANIFEST_FILENAME,
  PROJECT_MANIFEST_RELATIVE_PATH,
  findProjectManifestPath,
  projectManifestSchema,
  readProjectManifest,
  repoContractFromManifest,
} from './project-manifest.js'
export type {
  ProjectManifest,
  ProjectManifestResult,
} from './project-manifest.js'
export {
  CANONICAL_CHARTER_RELATIVE_PATH,
  CHARTER_BLOCK_BEGIN_PREFIX,
  CHARTER_BLOCK_END,
  checkCharterBlock,
  extractCharterBlock,
  findRepoRootForCharter,
  resolveCanonicalCharterPath,
  syncCharterBlock,
} from './charter-block.js'
export type {
  CharterBlockCheckResult,
  CharterBlockSyncResult,
} from './charter-block.js'
export {
  collectDefaultBranchKnowledgeFiles,
  commandKnowledge,
  commandKnowledgeSync,
  resolveDefaultBranchRef,
} from './knowledge-sync.js'
export type {
  CollectedKnowledgeFiles,
  KnowledgeSyncDeps,
} from './knowledge-sync.js'
export {
  collectDefaultBranchSoftwareCatalog,
  commandSoftware,
  commandSoftwareSync,
} from './software-sync.js'
export type {
  CollectedSoftwareCatalog,
  SoftwareSyncDeps,
} from './software-sync.js'
export { buildFleetContext, readFleetContext, formatFleetContext, type FleetContext } from './fleet-context.js'
export { buildLaunchRecipe, LaunchRecipeError } from './daemon/launch-recipe.js'
export {
  launchCheckSettings,
  requestedAgentType,
} from './daemon/launch/agent-type.js'
export {
  formatLaunchChecks,
  launchProblems,
  refusedAnswer,
  runLaunchCheck,
  type LaunchAnswer,
  type LaunchCheck,
} from './daemon/launch/check.js'
export { launchCheckDeps } from './daemon/launch/check-deps.js'
export {
  RexLaunchError,
  REX_UNAVAILABLE_HINT,
  type RexLaunchErrorKind,
} from './runtimes/rex-runner.js'
export {
  launchRexRecipe,
  recordRexBinding,
  startRexRecipe,
} from './daemon/rex-recipe-launcher.js'
export type {
  LaunchRexRecipeInput,
  LaunchRexRecipeResult,
  RecordRexBindingInput,
  RecordRexBindingResult,
  StartRexRecipeInput,
  StartRexRecipeResult,
} from './daemon/rex-recipe-launcher.js'
export { cachedRead } from './local-cache.js'
export { readSessionState } from './session-state.js'
export {
  flushSessionUpdate,
  supersedeSessionUpdate,
} from './session-updates.js'
export {
  createFileServiceTokenStore,
  retryRejectedServiceToken,
} from './integration/service-token-store.js'
