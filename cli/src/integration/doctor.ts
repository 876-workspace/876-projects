import { projectsFetch } from '@876/projects/request-timeout'
import { readFile, realpath, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  createProjectsClient,
  createProjectsServiceCredential,
  isProjectsOutageStatus,
  projectsApiUnavailable,
} from '@876/projects'
import {
  formatBuildProvenance,
  type BuildCurrency,
} from '@876/projects/agent-tools/build-provenance'
import { daemonPaths, SYSTEMD_UNIT } from '@876/projects/agent-daemon'
import {
  formatRefreshRecord,
  readRefreshRecord,
} from '../daemon/local-tools-refresh.js'
import { daemonOutsideUnit } from '../daemon/service.js'
import { apiVersion, inspectMcpBuildCurrency } from '../api-version.js'
import type { AgentToolsBuilds } from '../build-currency.js'
import { checkCharterBlock, findRepoRootForCharter } from '../charter-block.js'
import type { HostEnvironment } from '../env.js'
import {
  readProjectManifest,
  type ProjectManifest,
} from '../project-manifest.js'
import { cliClientIdentity } from '../version.js'
import {
  createConnectServiceCredential,
  credentialsPath,
  readConnectAccessToken,
  readCredentialsFile,
  validatePlatformKey,
  type ConnectSession,
  type Credentials,
} from './credentials.js'
import type { HookHarness } from './hook-normalize.js'
import { HARNESS_ADAPTERS } from '../harnesses/adapters.js'
import {
  ACCOUNT_CONFIG_VARIABLES,
  expandConfigLocation,
  installRouteOf,
  readAccountsConfig,
} from '../daemon/accounts.js'
import { rootSandboxFailure } from '../daemon/root-sandbox.js'
import { readMachineId } from '../daemon/machine.js'
import { resolveDelegationApi } from '../daemon/delegations.js'
import { readFleetStatus } from '../daemon/fleet-read.js'
import { probeMcpLoading } from './mcp-loading.js'
import { findMcpRepoRoot, mcpDotEnvMismatches } from './mcp-connection.js'
import { strayMcpWrappers } from './mcp-wrapper.js'
import {
  detectTargets,
  claudeTodosEnabled,
  hasHooks,
  lacksRecordCheck,
  staleHooks,
  hasMcpEntry,
  managedOpenCodePlugins,
  mcpEntryProblem,
} from './setup.js'

export interface DoctorCheck {
  name: string
  ok: boolean
  detail: string
  warning?: boolean
}

export interface DoctorOptions {
  /** Working directory for repository checks (`project manifest`, `charter block`). */
  cwd?: string
  /** Override path to the canonical charter block file; pass `null` to treat it as unreachable. */
  canonicalCharterPath?: string | null
  env?: Record<string, string | undefined>
  /** Overrides root detection (tests). */
  isRoot?: boolean
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

const epochSeconds = () => Math.floor(Date.now() / 1000)

export async function runDoctor(
  env: HostEnvironment,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  now: () => number = epochSeconds,
  /** Build currency to report; `eight76 doctor` passes it, `connect` does not. */
  builds: AgentToolsBuilds | null = null,
  /** Repository checks; `eight76 doctor` passes `{ cwd }`, `connect` does not. */
  options?: DoctorOptions
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = []
  const file = await readCredentialsFile(env.homeDir)
  const creds = file?.active === 'login' ? file.legacy : null
  const connect = file?.active === 'connect' ? file.connect : null
  const processEnv = options?.env ?? process.env
  const path = credentialsPath(env.homeDir)
  if (!creds && !connect) {
    checks.push({
      name: 'credentials',
      ok: false,
      detail: `missing or incomplete (${path}); run eight76 connect (or eight76 login --org)`,
    })
  } else {
    let mode = ''
    try {
      mode = ((await stat(path)).mode & 0o777).toString(8)
    } catch {}
    checks.push({
      name: 'credentials',
      ok: mode === '600' || env.platform === 'win32',
      detail: mode === '600' ? path : `${path} has mode ${mode}, expected 600`,
    })
    if (connect) {
      // Hosted/self-hosted connect sessions carry access + refresh tokens;
      // a refreshable expired token still passes until refresh fails.
      const ttl = connect.tokens.expiresAt - now()
      const refreshable = Boolean(connect.tokens.refreshToken)
      const ok = !expired(ttl, refreshable)
      checks.push({
        name: 'connect tokens',
        ok,
        detail:
          ttl >= 0
            ? `access token valid for ${ttl}s`
            : refreshable
              ? 'expired; refreshable with the stored refresh token'
              : 'expired without a refresh token',
      })
    }
    if (creds) {
      const key = await validatePlatformKey(creds, fetchImpl)
      checks.push({
        name: 'platform key',
        ok: key.ok,
        detail: key.ok ? 'service-token exchange succeeded' : key.error,
      })
      if (!creds.userId)
        checks.push({
          name: 'login user',
          ok: true,
          warning: true,
          detail:
            'saved login has no userId, so an MCP started without PROJECTS_DEFAULT_USER_ID (a service, cron or remote-control session) sees no projects or sessions; run eight76 login --user <your user id>',
        })
    }
  }
  const savedOrganization = creds?.organizationId ?? connect?.organizationId
  const environmentOrganization = processEnv.PROJECTS_ORGANIZATION_ID?.trim()
  const hasLauncherCredential = Boolean(
    processEnv.PROJECTS_DELEGATION_TOKEN?.trim() ||
    processEnv.API_876_SECRET_KEY?.trim() ||
    processEnv.LOCAL_SERVICE_KEY?.trim()
  )
  if (
    savedOrganization &&
    environmentOrganization &&
    environmentOrganization !== savedOrganization &&
    !hasLauncherCredential
  ) {
    checks.push({
      name: 'mcp organization',
      ok: false,
      detail:
        'PROJECTS_ORGANIZATION_ID differs from the active saved credentials. Remove the stale environment override or sign in to the intended organization.',
    })
  }
  const savedKey = file?.legacy?.apiKey
  if (savedKey) {
    const mismatches = ['PROJECTS_INTERNAL_KEY', 'API_876_SECRET_KEY'].filter(
      (name) => {
        const value = processEnv[name]?.trim()
        return value && value !== savedKey
      }
    )
    if (mismatches.length)
      checks.push({
        name: 'mcp environment',
        ok: true,
        warning: true,
        detail: `Saved key in credentials.json differs from the environment for ${mismatches.join(', ')}.`,
      })
  }
  const apiBaseUrl =
    creds?.projectsApiUrl ??
    (connect
      ? (connect.projectsApiUrl ?? connect.origin)
      : processEnv.PROJECTS_API_URL?.trim() || null)
  if (apiBaseUrl) await reachabilityCheck('projects api', apiBaseUrl)
  const buildCurrency = await inspectMcpBuildCurrency({
    homeDir: env.homeDir,
    env: processEnv,
    ...(builds?.repoDir ? { repoDir: builds.repoDir } : {}),
    apiBaseUrl,
    fetchImpl,
  })
  const stored =
    creds ??
    (connect && {
      apiUrl: connect.projectsApiUrl ?? connect.origin,
      projectsApiUrl: connect.projectsApiUrl ?? connect.origin,
    })
  if (stored) {
    const cwdRepo = options?.cwd ? findMcpRepoRoot(options.cwd) : null
    const mcpDirs = new Set([
      buildCurrency.mcpDir,
      cwdRepo ? join(cwdRepo, 'mcp') : null,
      builds?.repoDir ? join(builds.repoDir, 'mcp') : null,
    ])
    for (const mcpDir of mcpDirs) {
      if (!mcpDir) continue
      const dotEnv = join(mcpDir, '.env')
      const mismatches = await mcpDotEnvMismatches(dotEnv, stored)
      if (mismatches.length)
        checks.push({
          name: 'mcp .env',
          ok: true,
          warning: true,
          detail: `${dotEnv} differs from credentials.json for ${mismatches.join(', ')}. Older MCP launchers that load this file can override saved credentials.`,
        })
    }
  }
  if (buildCurrency.builtRevision !== null || buildCurrency.stale) {
    const dirty = buildCurrency.builtRevision?.endsWith('-dirty') ?? false
    checks.push({
      name: 'mcp build',
      ok: !buildCurrency.stale && !dirty,
      detail: buildCurrency.stale
        ? (buildCurrency.warning ?? 'stale MCP build')
        : dirty
          ? `revision ${buildCurrency.builtRevision} was built from uncommitted changes; rebuild from a clean checkout`
          : `revision ${buildCurrency.builtRevision}${
              buildCurrency.originMain
                ? ` (origin/main ${buildCurrency.originMain})`
                : ''
            }`,
    })
  }
  for (const stray of strayMcpWrappers(env))
    // TODO(guidance): say that the wrapper starts another checkout than the
    // installed eight76, and that `eight76 mcp sync` repairs it.
    checks.push({
      name: 'mcp wrapper',
      ok: false,
      detail: `${stray.path} -> ${stray.starts}; eight76 -> ${stray.installed}`,
    })
  const outside = await daemonOutsideUnit({
    homeDir: env.homeDir,
    platform: env.platform,
    env: processEnv,
  })
  if (outside !== null)
    checks.push({
      name: 'agent service',
      ok: false,
      detail: `the daemon, pid ${outside}, runs outside ${SYSTEMD_UNIT}; run eight76 daemon restart to move it into the service`,
    })
  const refresh = await readRefreshRecord(
    daemonPaths(env.homeDir, process.env).dir
  )
  if (refresh.result)
    checks.push({
      name: 'local tools refresh',
      ok: refresh.result === 'ok',
      detail: formatRefreshRecord(refresh),
    })
  if (builds) {
    for (const [name, currency] of [
      ['cli build provenance', builds.cli],
      ['mcp build provenance', builds.mcp],
    ] as const)
      checks.push({
        name,
        ok: isBuildOk(currency),
        detail: formatBuildProvenance(currency),
      })
  }
  const accountsConfig = await readAccountsConfig(env.homeDir).catch(() => null)
  for (const [id, instance] of Object.entries(
    accountsConfig?.instances ?? {}
  )) {
    const variable = ACCOUNT_CONFIG_VARIABLES[instance.harness]
    const configDir =
      instance.configDir ??
      (variable ? instance.env?.[variable] : undefined) ??
      null
    if (configDir) {
      const expanded = expandConfigLocation(configDir, env.homeDir)
      const exists = await stat(expanded).then(
        () => true,
        () => false
      )
      checks.push({
        name: `install ${id}`,
        ok: true,
        ...(exists ? {} : { warning: true }),
        detail: `${instance.harness} account ${instance.accountKey}, config dir ${configDir}${exists ? '' : ' (missing)'}`,
      })
    } else {
      checks.push({
        name: `install ${id}`,
        ok: true,
        detail: `${instance.harness} account ${instance.accountKey}, config dir default`,
      })
    }
    if (instance.runtime === 't3') continue
    const problem = rootSandboxFailure(
      installRouteOf(instance, env.homeDir),
      id,
      options?.isRoot
    )
    if (problem)
      checks.push({
        name: `install ${id} root sandbox`,
        ok: false,
        detail: problem,
      })
  }
  const detected = await detectTargets(env, processEnv)
  const codexHomes = new Set([
    resolve(
      expandConfigLocation(
        processEnv.CODEX_HOME || join(env.homeDir, '.codex'),
        env.homeDir
      )
    ),
  ])
  for (const instance of Object.values(accountsConfig?.instances ?? {})) {
    if (instance.harness === 'codex' && instance.runtime !== 't3') {
      const location = instance.configDir ?? instance.env?.CODEX_HOME
      if (location)
        codexHomes.add(resolve(expandConfigLocation(location, env.homeDir)))
    }
  }
  const machine = await readMachineId(env.homeDir)
  const authFiles = await Promise.all(
    [...codexHomes].map(async (codexHome) => {
      const auth = join(codexHome, 'auth.json')
      const info = await stat(auth).catch(() => null)
      return { auth, info }
    })
  )
  const api =
    machine && authFiles.some(({ info }) => info?.isFile())
      ? await resolveDelegationApi(env.homeDir).catch(() => null)
      : null
  const fleet = api ? await readFleetStatus(api) : null
  for (const { auth, info } of authFiles) {
    if (!info?.isFile()) continue
    const resolved = await realpath(auth).catch(() => auth)
    const matching = fleet?.ok
      ? fleet.fleet.machines.filter(
          (entry) =>
            entry.id !== machine &&
            entry.inventories?.credentials.some(
              (file) =>
                file.exists &&
                file.path.replaceAll('\\', '/').endsWith('/.codex/auth.json') &&
                file.mtime === Math.floor(info.mtimeMs / 1000)
            )
        )
      : []
    const suspected = resolved !== auth || info.nlink > 1 || matching.length > 0
    checks.push({
      name: 'codex device sign-in',
      ok: !suspected,
      warning: suspected || !fleet?.ok,
      detail: suspected
        ? `Possible shared or copied auth.json${matching.length ? ` on ${matching.map((entry) => entry.label).join(', ')}` : ''}. Sign in separately with codex login --device-auth.`
        : `No local link or matching fleet file metadata detected. Confirm this machine was signed in separately with codex login --device-auth; never copy auth.json.${fleet?.ok ? '' : ' Fleet comparison unavailable.'}`,
    })
  }
  if (detected.length === 0)
    checks.push({ name: 'harnesses', ok: false, detail: 'none detected' })
  // Harness listings are slow and independent: start them together so doctor
  // waits for the slowest one (10 s at most), not the sum of all of them.
  const loads = new Map<string, ReturnType<typeof probeMcpLoading>>()
  for (const { target } of detected) {
    if (!target.mcpFile) continue
    const mcp = await readOptional(target.mcpFile(env.homeDir))
    const adapter = HARNESS_ADAPTERS.find((entry) => entry.id === target.id)
    if (
      adapter &&
      hasMcpEntry(target.id, mcp) &&
      mcpEntryProblem(target.id, mcp) === null
    )
      loads.set(target.id, probeMcpLoading(env, adapter.id, processEnv))
  }
  for (const { target } of detected) {
    if (!target.mcpFile) {
      checks.push({
        name: `${target.id} mcp`,
        ok: true,
        detail:
          'No verified MCP file integration; launcher process tracking only',
      })
      continue
    }
    const mcp = await readOptional(target.mcpFile(env.homeDir))
    const present = hasMcpEntry(target.id, mcp)
    const problem = present ? mcpEntryProblem(target.id, mcp) : null
    checks.push({
      name: `${target.id} mcp`,
      ok: present && problem === null,
      detail: !present
        ? 'entry missing; run eight76 setup'
        : problem
          ? `entry cannot launch (${problem}); run eight76 mcp sync to repair`
          : 'entry present',
    })
    if (present && problem === null) {
      const pending = loads.get(target.id)
      if (pending) {
        const load = await pending
        checks.push({
          name: `${target.id} mcp loaded`,
          ok: load.state !== 'not-loaded',
          warning: load.state === 'unverified',
          detail: `${load.state}: ${load.reason}`,
        })
      }
    }
    if (target.hooks && target.hooksFile) {
      const hooks = await readOptional(target.hooksFile(env.homeDir))
      const ok = hasHooks(target.id as HookHarness, hooks)
      if (target.id === 'claude-code')
        checks.push({
          name: `${target.name} CLAUDE_CODE_ENABLE_TODO_TOOLS`,
          ok: claudeTodosEnabled(hooks),
          detail: target.hooksFile(env.homeDir),
        })
      // OpenCode reads plugins from two folders; more than one managed copy
      // forwards every event twice.
      const copies =
        target.id === 'opencode'
          ? await managedOpenCodePlugins(env.homeDir)
          : []
      checks.push({
        name: `${target.id === 'claude-code' ? target.name : target.id} hooks`,
        ok: ok && copies.length <= 1,
        detail: !ok
          ? 'missing; run eight76 setup'
          : copies.length > 1
            ? `${copies.length} managed plugin files (${copies.join(', ')}); run eight76 setup to keep one`
            : 'present',
      })
      if (ok && lacksRecordCheck(target.id as HookHarness, hooks))
        checks.push({
          name: `${target.id === 'claude-code' ? target.name : target.id} record check`,
          ok: false,
          detail: 'missing; run eight76 setup',
        })
      const stale = staleHooks(target.id as HookHarness, hooks)
      if (stale.length)
        checks.push({
          name: `${target.id} hook matchers`,
          ok: false,
          detail: `matcher names a retired tool (${stale.join(', ')}); run eight76 setup to rewrite it`,
        })
    }
  }
  if (options?.cwd) {
    const manifestResult = readProjectManifest(options.cwd)
    const credentialOrganization =
      connect?.organizationId ?? creds?.organizationId
    if (manifestResult.status === 'missing') {
      checks.push({
        name: 'project manifest',
        ok: false,
        detail:
          'missing (.876/project.json not found); create .876/project.json with organization, project, and profile',
      })
    } else if (manifestResult.status === 'invalid') {
      checks.push({
        name: 'project manifest',
        ok: false,
        detail: `invalid (${manifestResult.path}): ${manifestResult.error}`,
      })
    } else if (
      credentialOrganization &&
      manifestResult.manifest.organization !== credentialOrganization
    ) {
      checks.push({
        name: 'project manifest',
        ok: false,
        detail: `organization mismatch in ${manifestResult.path}: the manifest uses ${manifestResult.manifest.organization}, but the active credential uses ${credentialOrganization}. Set the manifest's "organization" to ${credentialOrganization} or sign in to the manifest organization.`,
      })
    } else {
      const { manifest } = manifestResult
      const lookup = await verifyManifestProject(
        manifest,
        creds,
        connect,
        env,
        fetchImpl,
        now
      )
      if (lookup.ok) {
        checks.push({
          name: 'project manifest',
          ok: true,
          detail: `${lookup.key} (${lookup.name}) in ${manifest.organization} (profile ${manifest.profile})`,
        })
      } else if (lookup.notFound) {
        checks.push({
          name: 'project manifest',
          ok: false,
          detail: `project "${manifest.project}" not found in organization ${manifest.organization} (${manifestResult.path})`,
        })
      } else {
        checks.push({
          name: 'project manifest',
          ok: false,
          detail: `valid (${manifest.project} in ${manifest.organization}), but project lookup failed: ${lookup.error}`,
        })
      }
    }

    const repoRoot =
      manifestResult.status === 'missing'
        ? findRepoRootForCharter(options.cwd)
        : manifestResult.repoRoot
    const charter = checkCharterBlock(repoRoot, options.canonicalCharterPath)
    switch (charter.status) {
      case 'matches':
        checks.push({
          name: 'charter block',
          ok: true,
          detail: `present and matches canonical (${charter.canonicalPath})`,
        })
        break
      case 'present-unverified':
        checks.push({
          name: 'charter block',
          ok: true,
          detail: `present in ${charter.agentsPath} (canonical charter file not reachable)`,
        })
        break
      case 'differs':
        checks.push({
          name: 'charter block',
          ok: false,
          detail: `AGENTS.md charter block differs from canonical (${charter.canonicalPath}); copy the block from the canonical file`,
        })
        break
      case 'missing-block':
        checks.push({
          name: 'charter block',
          ok: false,
          detail: `missing 876-ecosystem charter block in ${charter.agentsPath}`,
        })
        break
      case 'missing-file':
        checks.push({
          name: 'charter block',
          ok: false,
          detail: `AGENTS.md not found in ${repoRoot}`,
        })
        break
    }
  }
  return checks

  function expired(ttl: number, refreshable: boolean): boolean {
    return ttl < 0 && !refreshable
  }

  async function reachabilityCheck(name: string, baseUrl: string) {
    try {
      const response = await projectsFetch(fetchImpl)(
        `${baseUrl.replace(/\/+$/, '')}/health`,
        {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(5000),
        }
      )
      const detail = isProjectsOutageStatus(response.status)
        ? projectsApiUnavailable(baseUrl, response.status).message
        : `${baseUrl} responded ${response.status}${response.ok ? `; API commit: ${await apiVersion(baseUrl, fetchImpl)}` : ''}`
      checks.push({
        name,
        ok: response.ok,
        detail,
      })
    } catch (error) {
      checks.push({
        name,
        ok: false,
        detail: `${baseUrl} unreachable: ${error instanceof Error ? error.message : 'error'}`,
      })
    }
  }
}

/** Current and installed-package builds pass; stale or missing ones need `agent-tools:build`. */
function isBuildOk(currency: BuildCurrency): boolean {
  return currency.status === 'current' || currency.status === 'unknown'
}

type ManifestProjectLookup =
  | { ok: true; id: string; key: string; name: string }
  | { ok: false; notFound: true }
  | { ok: false; notFound?: false; error: string }

async function verifyManifestProject(
  manifest: ProjectManifest,
  creds: Credentials | null,
  connect: ConnectSession | null,
  env: HostEnvironment,
  fetchImpl: typeof fetch,
  now: () => number
): Promise<ManifestProjectLookup> {
  let baseUrl: string
  let credential
  if (connect) {
    const token = await readConnectAccessToken(env.homeDir, {
      fetch: fetchImpl,
      now,
    })
    if (!token) {
      return {
        ok: false,
        error: 'connect access token missing or could not be refreshed',
      }
    }
    baseUrl = connect.projectsApiUrl ?? connect.origin
    credential = createConnectServiceCredential(async () => token.accessToken)
  } else if (creds) {
    baseUrl = creds.projectsApiUrl ?? creds.apiUrl
    credential = createProjectsServiceCredential({
      secretKey: creds.apiKey,
      baseUrl,
      fetch: fetchImpl,
    })
  } else {
    return {
      ok: false,
      error: 'credentials missing; run eight76 connect or eight76 login',
    }
  }

  const client = createProjectsClient({
    baseUrl,
    credential,
    fetch: fetchImpl,
    client: cliClientIdentity(),
  })

  try {
    let startingAfter: string | undefined
    const needleUpper = manifest.project.toUpperCase()
    do {
      const listed = await client.projects.list(manifest.organization, {
        limit: 100,
        includeArchived: true,
        ...(startingAfter ? { startingAfter } : {}),
        signal: AbortSignal.timeout(5000),
      })
      if (listed.error) {
        return { ok: false, error: listed.error.message }
      }
      const match = listed.data.data.find(
        (project) =>
          project.id === manifest.project ||
          project.key.toUpperCase() === needleUpper
      )
      if (match) {
        return { ok: true, id: match.id, key: match.key, name: match.name }
      }
      if (!listed.data.has_more) break
      startingAfter = listed.data.data.at(-1)?.id
    } while (startingAfter)
    return { ok: false, notFound: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export const renderCheck = (c: DoctorCheck) =>
  `${c.warning ? 'WARN' : c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`
