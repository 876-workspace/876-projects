import {
  chmod,
  mkdir,
  open,
  readdir,
  readFile,
  stat,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import {
  ACCOUNT_KINDS,
  ACCOUNT_STATUSES,
  ACCOUNT_VISIBILITIES,
  type Account,
  type AccountInstance,
  type AccountKind,
  type AccountStatus,
  type AccountVisibility,
  type UpsertAccountInput,
  type UpsertAccountInstanceInput,
} from '@876/projects/accounts'
import {
  computeAccountRef,
  computeInstallAccountRef,
  computeLinkedAccountRef,
} from '@876/projects/agent-daemon'
import {
  LIMIT_CONFIDENCES,
  type LimitConfidence,
} from '@876/projects/usage-ledger'
import type { HostEnvironment } from '../env.js'
import { maskEmail, readAccountProfile } from './account-profile.js'
import {
  codexAccountReference,
  readAccountState,
  setNamesSent,
} from './account-state.js'
import { readMachineCredential } from './machine-monitor.js'
import { accountInstance } from './observer.js'
import {
  checkSecretLookingEnv,
  readProfilesConfig,
  type LaunchProfileEntry,
  type LaunchProfilesConfig,
} from './profiles.js'

const SAFE_ENV_VAR_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/
const RAW_SECRET_TEXT_RE =
  /(?:^|[\s=:])(?:sk-[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{10,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[0-9A-Za-z-]{10,})/i

export const localAccountEntrySchema = z.strictObject({
  accountKey: z.string().min(1).max(200),
  label: z.string().min(1).max(200),
  providerKey: z.string().min(1).max(100),
  kind: z.enum(ACCOUNT_KINDS),
  visibility: z.enum(ACCOUNT_VISIBILITIES).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  providerAccountId: z.string().min(1).max(200).nullable().optional(),
  accountRef: z.string().min(1).max(200).nullable().optional(),
  linkId: z.uuid().optional(),
  planId: z.string().min(1).max(200).nullable().optional(),
  planLabel: z.string().min(1).max(200).nullable().optional(),
  renew: z.string().min(1).max(60).nullable().optional(),
  renewsAt: z.number().int().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
})
export type LocalAccountEntry = z.infer<typeof localAccountEntrySchema>

export const localInstanceEntrySchema = z.strictObject({
  id: z.string().min(1).max(200),
  harness: z.string().min(1).max(100),
  accountKey: z.string().min(1).max(200),
  configDir: z.string().min(1).max(500).nullable().optional(),
  env: z.record(z.string(), z.string()).optional(),
  apiKeyEnv: z.string().min(1).max(120).nullable().optional(),
  t3InstanceId: z.string().min(1).max(200).nullable().optional(),
  confidence: z.enum(LIMIT_CONFIDENCES).optional(),
  runtime: z.enum(['process', 't3']).optional(),
  environmentUrl: z.string().trim().url().optional(),
  providerInstanceId: z.string().trim().min(1).optional(),
  workspaceStrategy: z
    .enum(['worktree', 'existing_worktree', 'root'])
    .optional(),
  access: z.enum(['standard', 'trusted']).optional(),
  rootSandbox: z.boolean().optional(),
  args: z.array(z.string()).optional(),
  minMemoryMb: z.number().int().positive().optional(),
  authCheck: z.array(z.string()).optional(),
  maxRuntimeMs: z.number().int().positive().optional(),
})
export type LocalInstanceEntry = z.infer<typeof localInstanceEntrySchema>

export const accountsConfigSchema = z.strictObject({
  accounts: z.record(z.string(), localAccountEntrySchema).default({}),
  instances: z.record(z.string(), localInstanceEntrySchema).default({}),
})
export type AccountsConfig = z.infer<typeof accountsConfigSchema>

export function accountsConfigPath(homeDir: string): string {
  return join(homeDir, '.876', 'accounts.json')
}

export function assertNoSecretText(field: string, value: string): void {
  const envWarnings = checkSecretLookingEnv({ [field]: value })
  if (envWarnings.length > 0 || RAW_SECRET_TEXT_RE.test(value)) {
    throw new Error(
      `Refusing secret-looking value in ${field}; store only env variable names or non-secret identifiers in ~/.876/accounts.json.`
    )
  }
}

export function assertSafeEnvVarName(field: string, name: string): void {
  if (!SAFE_ENV_VAR_NAME_RE.test(name) || RAW_SECRET_TEXT_RE.test(name)) {
    throw new Error(
      `Invalid env variable name in ${field}: pass only an env variable name such as OPENROUTER_API_KEY, never an assignment or secret value.`
    )
  }
  assertNoSecretText('envVarName', name)
}

export function assertSafeEnvMap(
  field: string,
  envMap: Record<string, string> | undefined
): void {
  if (!envMap) return
  const warnings = checkSecretLookingEnv(envMap)
  if (warnings.length > 0) {
    throw new Error(
      `Refusing secret-looking env configuration in ${field}: ${warnings.join(' ')}`
    )
  }
}

export function validateAccountsConfigNoSecrets(config: AccountsConfig): void {
  for (const [key, account] of Object.entries(config.accounts)) {
    assertNoSecretText('accountKey', key)
    assertNoSecretText('accountKey', account.accountKey)
    assertNoSecretText('label', account.label)
    assertNoSecretText('providerKey', account.providerKey)
    if (account.providerAccountId) {
      assertNoSecretText('providerAccountId', account.providerAccountId)
    }
    if (account.accountRef) assertNoSecretText('accountRef', account.accountRef)
    if (account.planId) assertNoSecretText('planId', account.planId)
    if (account.planLabel) assertNoSecretText('planLabel', account.planLabel)
    if (account.notes) assertNoSecretText('notes', account.notes)
  }
  for (const [key, instance] of Object.entries(config.instances)) {
    assertNoSecretText('instanceId', key)
    assertNoSecretText('instanceId', instance.id)
    assertNoSecretText('harness', instance.harness)
    assertNoSecretText('accountKey', instance.accountKey)
    if (instance.configDir) assertNoSecretText('configDir', instance.configDir)
    if (instance.t3InstanceId) {
      assertNoSecretText('t3InstanceId', instance.t3InstanceId)
    }
    if (instance.apiKeyEnv) {
      assertSafeEnvVarName('apiKeyEnv', instance.apiKeyEnv)
    }
    assertSafeEnvMap(`instance.${key}.env`, instance.env)
  }
}

function emptyAccountsConfig(): AccountsConfig {
  return { accounts: {}, instances: {} }
}

function lookupRecord<T>(
  record: Record<string, T>,
  key: string | undefined
): T | undefined {
  if (key === undefined || !Object.hasOwn(record, key)) return undefined
  return record[key]
}

export async function readAccountsConfig(
  homeDir: string
): Promise<AccountsConfig> {
  try {
    const raw = await readFile(accountsConfigPath(homeDir), 'utf8')
    const parsed = accountsConfigSchema.parse(JSON.parse(raw))
    validateAccountsConfigNoSecrets(parsed)
    return parsed
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return emptyAccountsConfig()
    }
    throw error
  }
}

export async function writeAccountsConfig(
  homeDir: string,
  config: AccountsConfig
): Promise<void> {
  const parsed = accountsConfigSchema.parse(config)
  validateAccountsConfigNoSecrets(parsed)
  const file = accountsConfigPath(homeDir)
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  await writeFile(file, `${JSON.stringify(parsed, null, 2)}\n`, {
    mode: 0o600,
  })
  await chmod(file, 0o600)
}

export function normalizeConfigLocation(
  configDir: string,
  homeDir: string
): string {
  const trimmedHome = homeDir.replace(/\/+$/, '')
  const trimmedPath = configDir.replace(/\/+$/, '') || '/'
  if (trimmedPath === trimmedHome) return '~'
  if (trimmedPath.startsWith(`${trimmedHome}/`)) {
    return `~/${trimmedPath.slice(trimmedHome.length + 1)}`
  }
  return trimmedPath
}

export function expandConfigLocation(
  configLocation: string,
  homeDir: string
): string {
  if (configLocation === '~') return homeDir
  if (configLocation.startsWith('~/')) {
    return join(homeDir, configLocation.slice(2))
  }
  return configLocation
}

export function defaultProviderForHarness(harness: string): string {
  switch (harness) {
    case 'claude':
    case 'claude-code':
      return 'anthropic'
    case 'codex':
    case 'codex-cli':
    case 'codex-app':
      return 'openai'
    case 'agy':
    case 'antigravity':
    case 'gemini':
      return 'google'
    case 'opencode':
      return 'opencode'
    case 'openrouter':
      return 'openrouter'
    default:
      return harness
  }
}

export type ProviderAccountMetadata = {
  providerKey: string
  kind: AccountKind
  /** Non-secret persisted provider id when safe to write into accounts.json. */
  providerAccountId: string | null
  /** Transient identity string used to derive `accountRef` when present. */
  hashIdentity: string | null
  confidence: LimitConfidence
}

async function readJsonRecord(
  filePath: string
): Promise<Record<string, unknown> | null> {
  try {
    const raw = JSON.parse(await readFile(filePath, 'utf8'))
    return raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null
}

function pickSafeId(candidate: string | null, field: string): string | null {
  if (!candidate) return null
  if (RAW_SECRET_TEXT_RE.test(candidate)) return null
  if (checkSecretLookingEnv({ [field]: candidate }).length > 0) return null
  return candidate
}

const AGY_LOG_NAME_RE = /^cli-\d{8}_\d{6}\.log$/
const AGY_SIGNED_IN_RE =
  /^[IWE]\d{4} [\d:.]+\s+\d+ server_oauth\.go:\d+\] applyAuthResult: email=([^\s,]+@[^\s,]+),/gm
const AGY_LOGS_SCANNED = 20
const AGY_LOG_HEAD_BYTES = 64 * 1024

/**
 * The Google account agy last signed in as, from the head of its newest CLI
 * logs: agy records it on every start and keeps no account file. Callers hash
 * it and never persist it.
 */
async function readAgySignedInEmail(configDir: string): Promise<string | null> {
  const logDir = join(configDir, 'antigravity-cli', 'log')
  const names = await readdir(logDir).catch((): string[] => [])
  const newest = names
    .filter((name) => AGY_LOG_NAME_RE.test(name))
    .sort()
    .reverse()
    .slice(0, AGY_LOGS_SCANNED)
  for (const name of newest) {
    const head = await readHead(join(logDir, name), AGY_LOG_HEAD_BYTES)
    const email = [...head.matchAll(AGY_SIGNED_IN_RE)].at(-1)?.[1]
    if (email) return email
  }
  return null
}

async function readHead(filePath: string, bytes: number): Promise<string> {
  try {
    const handle = await open(filePath, 'r')
    try {
      const buffer = Buffer.alloc(bytes)
      const { bytesRead } = await handle.read(buffer, 0, bytes, 0)
      return buffer.toString('utf8', 0, bytesRead)
    } finally {
      await handle.close()
    }
  } catch {
    return ''
  }
}

/**
 * Reads only non-secret account identifiers from harness metadata directories.
 * Never reads token files such as `.credentials.json` or `oauth_creds.json`.
 */
export async function readProviderAccountMetadata(input: {
  harness: string
  configDir: string
  homeDir: string
}): Promise<ProviderAccountMetadata> {
  const providerKey = defaultProviderForHarness(input.harness)
  if (input.harness === 'opencode') {
    return {
      providerKey: 'opencode',
      kind: 'install',
      providerAccountId: null,
      hashIdentity: null,
      confidence: 'high',
    }
  }

  const resolvedDir = expandConfigLocation(input.configDir, input.homeDir)

  if (input.harness === 'codex' || providerKey === 'openai') {
    // Codex keeps its identity only in tokens, so the daemon mints its own
    // reference and never opens a file under the Codex directory.
    const reference = await codexAccountReference(input.homeDir, resolvedDir)
    return {
      providerKey,
      kind: 'subscription',
      providerAccountId: reference,
      hashIdentity: reference,
      confidence: 'high',
    }
  }

  if (input.harness === 'claude' || providerKey === 'anthropic') {
    const candidates = [join(resolvedDir, '.claude.json')]
    if (basename(resolvedDir) === '.claude') {
      candidates.push(join(dirname(resolvedDir), '.claude.json'))
    }
    candidates.push(
      join(resolvedDir, 'config.json'),
      join(resolvedDir, 'settings.json'),
      join(resolvedDir, 'account.json')
    )
    for (const file of candidates) {
      const record = await readJsonRecord(file)
      if (!record) continue
      const oauth =
        record.oauthAccount && typeof record.oauthAccount === 'object'
          ? (record.oauthAccount as Record<string, unknown>)
          : null
      const id = pickSafeId(
        nonEmptyString(oauth?.accountUuid) ??
          nonEmptyString(record.accountUuid) ??
          nonEmptyString(record.account_uuid) ??
          nonEmptyString(oauth?.organizationUuid) ??
          nonEmptyString(record.organizationUuid) ??
          nonEmptyString(record.userID) ??
          nonEmptyString(record.accountId),
        'providerAccountId'
      )
      if (id) {
        return {
          providerKey,
          kind: 'subscription',
          providerAccountId: id,
          hashIdentity: id,
          confidence: 'high',
        }
      }
    }
    return {
      providerKey,
      kind: 'subscription',
      providerAccountId: null,
      hashIdentity: null,
      confidence: 'low',
    }
  }

  if (input.harness === 'agy' || providerKey === 'google') {
    const candidates = [
      join(resolvedDir, 'google_accounts.json'),
      join(resolvedDir, 'account.json'),
      join(resolvedDir, 'settings.json'),
      join(resolvedDir, 'antigravity.json'),
    ]
    for (const file of candidates) {
      const record = await readJsonRecord(file)
      if (!record) continue
      const loginStore = basename(file) === 'google_accounts.json'
      const opaqueId = pickSafeId(
        nonEmptyString(record.googleAccountId) ??
          (loginStore
            ? (nonEmptyString(record.accountId) ?? nonEmptyString(record.sub))
            : null),
        'providerAccountId'
      )
      if (opaqueId) {
        return {
          providerKey,
          kind: 'subscription',
          providerAccountId: opaqueId,
          hashIdentity: opaqueId,
          confidence: 'high',
        }
      }
      const active = loginStore
        ? pickSafeId(nonEmptyString(record.active), 'providerAccountId')
        : null
      if (active?.includes('@')) {
        return {
          providerKey,
          kind: 'subscription',
          providerAccountId: null,
          hashIdentity: active,
          confidence: 'high',
        }
      }
    }
    const email = pickSafeId(
      await readAgySignedInEmail(resolvedDir),
      'providerAccountId'
    )
    return {
      providerKey,
      kind: 'subscription',
      providerAccountId: null,
      hashIdentity: email,
      confidence: email ? 'high' : 'low',
    }
  }

  return {
    providerKey,
    kind: 'subscription',
    providerAccountId: null,
    hashIdentity: null,
    confidence: 'low',
  }
}

export function resolveAccountRefFromParts(input: {
  salt: string | null | undefined
  machineId: string | null | undefined
  providerKey: string
  kind: AccountKind
  providerAccountId?: string | null
  hashIdentity?: string | null
  explicitAccountRef?: string | null
  configLocation?: string | null
  accountKey: string
  confidence?: LimitConfidence
}): { accountRef: string | null; confidence: LimitConfidence } {
  if (input.explicitAccountRef) {
    return {
      accountRef: input.explicitAccountRef,
      confidence: input.confidence ?? 'high',
    }
  }
  if (!input.salt) {
    return {
      accountRef: null,
      confidence: input.confidence ?? 'low',
    }
  }
  const location = input.configLocation ?? input.accountKey
  const identity = input.hashIdentity ?? input.providerAccountId ?? null
  if (input.kind === 'install') {
    if (!input.machineId) {
      return { accountRef: null, confidence: 'low' }
    }
    return {
      accountRef: computeInstallAccountRef({
        salt: input.salt,
        providerKey: input.providerKey,
        machineId: input.machineId,
        configLocation: location,
      }),
      confidence: input.confidence ?? 'high',
    }
  }
  if (identity) {
    return {
      accountRef: computeAccountRef({
        salt: input.salt,
        providerKey: input.providerKey,
        identity,
      }),
      confidence: input.confidence ?? 'high',
    }
  }
  if (!input.machineId) {
    return { accountRef: null, confidence: 'low' }
  }
  return {
    accountRef: computeInstallAccountRef({
      salt: input.salt,
      providerKey: input.providerKey,
      machineId: input.machineId,
      configLocation: location,
    }),
    confidence: 'low',
  }
}

export type DetectedAccountProposal = {
  id: string
  accountKey: string
  label: string
  harness: string
  providerKey: string
  kind: AccountKind
  configLocation: string
  providerAccountId: string | null
  accountRef: string | null
  confidence: LimitConfidence
  hashIdentity: string | null
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

function claudeVariantId(dirName: string): string {
  if (dirName === '.claude') return 'claude'
  const raw = dirName.replace(/^\.claude-/, '')
  const accountMatch = /^account(\d+)$/.exec(raw)
  if (accountMatch) return `claude${accountMatch[1]}`
  if (/^\d+$/.test(raw)) return `claude${raw}`
  return `claude-${raw}`
}

function codexVariantId(dirName: string): string {
  if (dirName === '.codex') return 'codex'
  const raw = dirName.replace(/^\.codex-/, '')
  const accountMatch = /^account(\d+)$/.exec(raw)
  if (accountMatch) return `codex${accountMatch[1]}`
  if (/^\d+$/.test(raw)) return `codex${raw}`
  return `codex-${raw}`
}

function agyVariantLabel(id: string): string {
  const suffix = id.replace(/^agy/, '')
  return suffix ? `Antigravity ${suffix.replace(/^-/, '')}` : 'Antigravity'
}

/**
 * Infers an account label from a profile's account-scoping env overrides
 * (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, or a non-default `HOME` such as
 * `~/agy2-home`) when `profile.account` is omitted. Returns `null` when
 * the profile uses the default home/config directory.
 */
export function inferAccountLabelFromEnv(
  harness: string,
  env: Record<string, string | undefined> | undefined,
  homeDir: string
): string | null {
  if (!env) return null
  const cleanHome = homeDir.replace(/\/+$/, '')
  if (harness === 'claude' && env.CLAUDE_CONFIG_DIR?.trim()) {
    const dir = env.CLAUDE_CONFIG_DIR.trim().replace(/\/+$/, '')
    if (dir && dir !== join(cleanHome, '.claude')) {
      return claudeVariantId(basename(dir))
    }
  }
  if (harness === 'codex' && env.CODEX_HOME?.trim()) {
    const dir = env.CODEX_HOME.trim().replace(/\/+$/, '')
    if (dir && dir !== join(cleanHome, '.codex')) {
      return codexVariantId(basename(dir))
    }
  }
  if (env.HOME?.trim()) {
    const dir = env.HOME.trim().replace(/\/+$/, '')
    if (dir && dir !== cleanHome) {
      const base = basename(dir)
      if (harness === 'agy' || harness === 'gemini') {
        const match = /^agy(\d*)-home$/.exec(base)
        if (match) return match[1] ? `agy${match[1]}` : 'agy'
      }
      if (base) return `${harness}-${base}`
    }
  }
  return null
}

export async function detectAccounts(
  host: HostEnvironment,
  options: {
    machineId?: string | null
    salt?: string | null
  } = {}
): Promise<DetectedAccountProposal[]> {
  const cred =
    options.salt && options.machineId
      ? null
      : await readMachineCredential(host.homeDir)
  const salt = options.salt ?? cred?.accountRefSalt ?? null
  const machineIdValue = options.machineId ?? cred?.machineId ?? null

  const candidates: Array<{
    id: string
    label: string
    harness: string
    configDir: string
    apiKeyEnv?: string | null
  }> = []

  const seenDirs = new Set<string>()
  const pushCandidate = (candidate: {
    id: string
    label: string
    harness: string
    configDir: string
    apiKeyEnv?: string | null
  }) => {
    const loc = normalizeConfigLocation(candidate.configDir, host.homeDir)
    const dedupeKey = `${candidate.harness}:${loc}`
    if (seenDirs.has(dedupeKey)) return
    seenDirs.add(dedupeKey)
    candidates.push({ ...candidate, configDir: loc })
  }

  let homeEntries: string[] = []
  try {
    homeEntries = (await readdir(host.homeDir)).sort()
  } catch {
    homeEntries = []
  }

  // Claude: ~/.claude first, then ~/.claude-* variants (e.g. ~/.claude-account2)
  const claudeDirs = homeEntries
    .filter((name) => name === '.claude' || name.startsWith('.claude-'))
    .sort((a, b) =>
      a === '.claude' ? -1 : b === '.claude' ? 1 : a.localeCompare(b)
    )
  for (const dirName of claudeDirs) {
    const full = join(host.homeDir, dirName)
    if (!(await isDirectory(full))) continue
    const id = claudeVariantId(dirName)
    const suffix = id === 'claude' ? '' : ` ${id.replace(/^claude-?/, '')}`
    pushCandidate({
      id,
      label: `Claude${suffix}`,
      harness: 'claude',
      configDir: full,
    })
  }

  // Codex: ~/.codex first, then ~/.codex-* variants
  const codexDirs = homeEntries
    .filter((name) => name === '.codex' || name.startsWith('.codex-'))
    .sort((a, b) =>
      a === '.codex' ? -1 : b === '.codex' ? 1 : a.localeCompare(b)
    )
  for (const dirName of codexDirs) {
    const full = join(host.homeDir, dirName)
    if (!(await isDirectory(full))) continue
    const id = codexVariantId(dirName)
    const suffix = id === 'codex' ? '' : ` ${id.replace(/^codex-?/, '')}`
    pushCandidate({
      id,
      label: `Codex${suffix}`,
      harness: 'codex',
      configDir: full,
    })
  }

  // Antigravity: ~/.gemini, ~/agy-home/.gemini, ~/agy2-home/.gemini, ~/agy3-home/.gemini
  if (await isDirectory(join(host.homeDir, '.gemini'))) {
    pushCandidate({
      id: 'agy',
      label: 'Antigravity',
      harness: 'agy',
      configDir: join(host.homeDir, '.gemini'),
    })
  }
  const agyHomes = homeEntries
    .filter((name) => /^agy\d*-home$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  for (const dirName of agyHomes) {
    const fullHome = join(host.homeDir, dirName)
    if (!(await isDirectory(fullHome))) continue
    const geminiDir = join(fullHome, '.gemini')
    const configDir = (await isDirectory(geminiDir)) ? geminiDir : fullHome
    const num = /^agy(\d*)-home$/.exec(dirName)?.[1] ?? ''
    const id = num ? `agy${num}` : 'agy'
    pushCandidate({
      id,
      label: agyVariantLabel(id),
      harness: 'agy',
      configDir,
    })
  }

  // OpenCode: ~/.local/share/opencode (or ~/.config/opencode fallback)
  const openCodeData = join(host.homeDir, '.local', 'share', 'opencode')
  const openCodeConfig = join(host.homeDir, '.config', 'opencode')
  if (await isDirectory(openCodeData)) {
    pushCandidate({
      id: 'opencode',
      label: 'OpenCode',
      harness: 'opencode',
      configDir: openCodeData,
    })
  } else if (await isDirectory(openCodeConfig)) {
    pushCandidate({
      id: 'opencode',
      label: 'OpenCode',
      harness: 'opencode',
      configDir: openCodeConfig,
    })
  }

  // Also include distinct config dirs defined in ~/.876/profiles.json
  const profilesConfig = await readProfilesConfig(host).catch(
    (): LaunchProfilesConfig => ({
      profiles: {},
    })
  )
  for (const [profileName, profile] of Object.entries(
    profilesConfig.profiles
  )) {
    if (!profile.env) continue
    const loc = accountInstance(profile.harness, profile.env, host.homeDir)
    if (!loc) continue
    const id = profile.account?.trim() || profileName
    pushCandidate({
      id,
      label: id,
      harness: profile.harness,
      configDir: loc,
    })
  }

  const results: DetectedAccountProposal[] = []
  for (const candidate of candidates) {
    const metadata = await readProviderAccountMetadata({
      harness: candidate.harness,
      configDir: candidate.configDir,
      homeDir: host.homeDir,
    })
    const resolved = resolveAccountRefFromParts({
      salt,
      machineId: machineIdValue,
      providerKey: metadata.providerKey,
      kind: metadata.kind,
      providerAccountId: metadata.providerAccountId,
      hashIdentity: metadata.hashIdentity,
      configLocation: candidate.configDir,
      accountKey: candidate.id,
      confidence: metadata.confidence,
    })
    results.push({
      id: candidate.id,
      accountKey: candidate.id,
      label: candidate.label,
      harness: candidate.harness,
      providerKey: metadata.providerKey,
      kind: metadata.kind,
      configLocation: candidate.configDir,
      providerAccountId: metadata.providerAccountId,
      accountRef: resolved.accountRef,
      confidence: resolved.confidence,
      hashIdentity: metadata.hashIdentity,
    })
  }
  return results
}

export async function upsertLocalAccount(
  host: HostEnvironment,
  input: LocalAccountEntry
): Promise<AccountsConfig> {
  const config = await readAccountsConfig(host.homeDir)
  config.accounts[input.accountKey] = localAccountEntrySchema.parse(input)
  await writeAccountsConfig(host.homeDir, config)
  return config
}

export async function mapLocalInstance(
  host: HostEnvironment,
  input: LocalInstanceEntry,
  account?: LocalAccountEntry
): Promise<AccountsConfig> {
  const config = await readAccountsConfig(host.homeDir)
  if (account?.accountKey === input.accountKey)
    config.accounts[account.accountKey] = localAccountEntrySchema.parse(account)
  if (!lookupRecord(config.accounts, input.accountKey)) {
    throw new Error(
      `Unknown account "${input.accountKey}". Add it first with eight76 accounts add or pass --provider.`
    )
  }
  config.instances[input.id] = localInstanceEntrySchema.parse(input)
  await writeAccountsConfig(host.homeDir, config)
  return config
}

/**
 * Registers an instance for every local account that has none, using the
 * config directory detection finds for the same account key: a
 * `~/.claude-account3` directory, or a profile whose `CLAUDE_CONFIG_DIR`
 * points at it. Accounts that already have an instance are left untouched,
 * and nothing is invented for an account detection does not know.
 */
export async function attachDetectedInstances(
  host: HostEnvironment,
  config?: AccountsConfig
): Promise<AccountsConfig> {
  const current = config ?? (await readAccountsConfig(host.homeDir))
  const missing = Object.values(current.accounts).filter(
    (account) =>
      !Object.values(current.instances).some(
        (instance) => instance.accountKey === account.accountKey
      )
  )
  if (missing.length === 0) return current

  const proposals = await detectAccounts(host)
  let changed = false
  for (const account of missing) {
    const proposal = proposals.find(
      (item) =>
        item.accountKey === account.accountKey && !current.instances[item.id]
    )
    if (!proposal) continue
    current.instances[proposal.id] = localInstanceEntrySchema.parse({
      id: proposal.id,
      harness: proposal.harness,
      accountKey: account.accountKey,
      configDir: expandConfigLocation(proposal.configLocation, host.homeDir),
      confidence: proposal.confidence,
    })
    changed = true
  }
  if (changed) await writeAccountsConfig(host.homeDir, current)
  return current
}

export type ResolvedAccountInfo = {
  /** Human-facing display label (`profile.account ?? account.label ?? profile.harness`). */
  label: string
  /** Canonical salted accountRef when enrolled/configured, else fallback label. */
  accountRef: string
  confidence: LimitConfidence
  account?: LocalAccountEntry
  instance?: LocalInstanceEntry
}

export const ACCOUNT_CONFIG_VARIABLES: Readonly<Record<string, string>> = {
  claude: 'CLAUDE_CONFIG_DIR',
  agy: 'HOME',
  codex: 'CODEX_HOME',
}

/** Unpinned multi-account profiles could inherit the caller's provider login. */
export async function missingAccountConfig(
  host: HostEnvironment,
  profile: LaunchProfileEntry
): Promise<string | null> {
  const variable = ACCOUNT_CONFIG_VARIABLES[profile.harness]
  if (!variable || profile.env?.[variable]?.trim() || profile.runtime === 't3')
    return null
  const config = await readAccountsConfig(host.homeDir)
  const detected = await detectAccounts(host)
  const locations = new Set([
    ...detected
      .filter((item) => item.harness === profile.harness)
      .map((item) => item.configLocation),
    ...Object.values(config.instances)
      .filter((item) => item.harness === profile.harness && item.configDir)
      .map((item) => normalizeConfigLocation(item.configDir!, host.homeDir)),
  ])
  return locations.size > 1 ? variable : null
}

export async function resolveAccountEntryRef(input: {
  homeDir: string
  account: LocalAccountEntry
  instance?: LocalInstanceEntry
  salt?: string | null
  machineId?: string | null
  readMetadata?: boolean
}): Promise<{ accountRef: string | null; confidence: LimitConfidence }> {
  const cred =
    input.salt && input.machineId
      ? null
      : await readMachineCredential(input.homeDir)
  const salt = input.salt ?? cred?.accountRefSalt ?? null
  const machineIdValue = input.machineId ?? cred?.machineId ?? null

  let metadata: ProviderAccountMetadata | null = null
  if (
    input.instance?.configDir &&
    (input.readMetadata !== false || input.instance.harness === 'codex')
  ) {
    metadata = await readProviderAccountMetadata({
      harness: input.instance.harness,
      configDir: input.instance.configDir,
      homeDir: input.homeDir,
    })
  }
  const providerAccountId =
    input.account.providerAccountId ?? metadata?.providerAccountId ?? null
  const hashIdentity =
    input.account.providerAccountId ?? metadata?.hashIdentity ?? null
  // An identity read now outranks the confidence stored when the instance was mapped.
  const confidence = metadata?.hashIdentity
    ? metadata.confidence
    : (input.instance?.confidence ??
      (providerAccountId || hashIdentity || input.account.kind === 'install'
        ? 'high'
        : 'low'))

  const configLocation = input.instance?.configDir
    ? normalizeConfigLocation(input.instance.configDir, input.homeDir)
    : input.instance?.apiKeyEnv
      ? `env:${input.instance.apiKeyEnv}`
      : (input.instance?.id ?? input.account.accountKey)

  if (input.account.linkId && salt && input.account.kind === 'subscription') {
    return {
      accountRef: computeLinkedAccountRef({
        salt,
        providerKey: input.account.providerKey,
        linkId: input.account.linkId,
      }),
      confidence: 'high',
    }
  }
  return resolveAccountRefFromParts({
    salt,
    machineId: machineIdValue,
    providerKey: input.account.providerKey,
    kind: input.account.kind,
    providerAccountId,
    hashIdentity,
    explicitAccountRef: input.account.accountRef ?? null,
    configLocation,
    accountKey: input.account.accountKey,
    confidence,
  })
}

/**
 * Resolves a LaunchProfileEntry into its human display label AND canonical
 * `accountRef`. Falls back to the profile's display label when the machine is
 * un-enrolled and no explicit `accountRef` is stored.
 */
export async function resolveProfileAccount(
  host: HostEnvironment,
  profile: LaunchProfileEntry,
  options: {
    env?: Record<string, string | undefined>
    salt?: string | null
    machineId?: string | null
    readOnly?: boolean
  } = {}
): Promise<ResolvedAccountInfo> {
  const inferredLabel = !profile.account
    ? inferAccountLabelFromEnv(profile.harness, profile.env, host.homeDir)
    : null
  const fallbackLabel = profile.account ?? inferredLabel ?? profile.harness
  const config = await readAccountsConfig(host.homeDir)
    .then((loaded) =>
      options.readOnly
        ? loaded
        : attachDetectedInstances(host, loaded).catch(() => loaded)
    )
    .catch(emptyAccountsConfig)
  const mergedEnv = { ...(options.env ?? {}), ...(profile.env ?? {}) }
  const dirFromEnv = accountInstance(profile.harness, mergedEnv, host.homeDir)

  const harnessInstances = Object.values(config.instances).filter(
    (entry) => entry.harness === profile.harness
  )
  const normalizedDir = dirFromEnv
    ? normalizeConfigLocation(dirFromEnv, host.homeDir)
    : null
  const instance =
    (normalizedDir && profile.runtime !== 't3'
      ? harnessInstances.find(
          (entry) =>
            entry.configDir &&
            normalizeConfigLocation(entry.configDir, host.homeDir) ===
              normalizedDir
        )
      : undefined) ??
    (profile.account
      ? harnessInstances.find(
          (entry) =>
            (entry.id === profile.account ||
              entry.accountKey === profile.account) &&
            (profile.runtime === 't3' ||
              !profile.env?.[ACCOUNT_CONFIG_VARIABLES[profile.harness]!] ||
              !entry.configDir)
        )
      : undefined) ??
    (!profile.account && !inferredLabel
      ? harnessInstances.find((entry) => entry.id === profile.harness)
      : undefined)

  const account =
    (instance
      ? lookupRecord(config.accounts, instance.accountKey)
      : undefined) ??
    (profile.account
      ? lookupRecord(config.accounts, profile.account)
      : undefined) ??
    (profile.account
      ? Object.values(config.accounts).find(
          (entry) =>
            entry.accountRef === profile.account ||
            entry.label === profile.account
        )
      : undefined)

  if (account) {
    const resolved = await resolveAccountEntryRef({
      homeDir: host.homeDir,
      account,
      instance,
      salt: options.salt,
      machineId: options.machineId,
    })
    return {
      label: profile.account ?? account.label,
      accountRef: resolved.accountRef ?? account.accountRef ?? fallbackLabel,
      confidence: resolved.confidence,
      account,
      instance,
    }
  }

  const cred =
    options.salt && options.machineId
      ? null
      : await readMachineCredential(host.homeDir)
  const salt = options.salt ?? cred?.accountRefSalt ?? null
  const machineIdValue = options.machineId ?? cred?.machineId ?? null

  if (salt && dirFromEnv) {
    const metadata = await readProviderAccountMetadata({
      harness: profile.harness,
      configDir: dirFromEnv,
      homeDir: host.homeDir,
    })
    const resolved = resolveAccountRefFromParts({
      salt,
      machineId: machineIdValue,
      providerKey: metadata.providerKey,
      kind: metadata.kind,
      providerAccountId: metadata.providerAccountId,
      hashIdentity: metadata.hashIdentity,
      configLocation: normalizeConfigLocation(dirFromEnv, host.homeDir),
      accountKey: fallbackLabel,
      confidence: metadata.confidence,
    })
    if (resolved.accountRef) {
      return {
        label: fallbackLabel,
        accountRef: resolved.accountRef,
        confidence: resolved.confidence,
      }
    }
  }

  return {
    label: fallbackLabel,
    accountRef: fallbackLabel,
    confidence: 'low',
  }
}

export async function resolveAccountTargetRef(
  homeDir: string,
  target: string,
  options: { salt?: string | null; machineId?: string | null } = {}
): Promise<{ accountRef: string; label: string }> {
  const config = await readAccountsConfig(homeDir).catch(emptyAccountsConfig)
  const byAccount =
    lookupRecord(config.accounts, target) ??
    Object.values(config.accounts).find(
      (entry) => entry.accountRef === target || entry.label === target
    )
  if (byAccount) {
    const instance = Object.values(config.instances).find(
      (entry) => entry.accountKey === byAccount.accountKey
    )
    const resolved = await resolveAccountEntryRef({
      homeDir,
      account: byAccount,
      instance,
      salt: options.salt,
      machineId: options.machineId,
    })
    return {
      accountRef: resolved.accountRef ?? byAccount.accountRef ?? target,
      label: byAccount.label,
    }
  }
  const byInstance = lookupRecord(config.instances, target)
  const account = byInstance
    ? lookupRecord(config.accounts, byInstance.accountKey)
    : undefined
  if (byInstance && account) {
    const resolved = await resolveAccountEntryRef({
      homeDir,
      account,
      instance: byInstance,
      salt: options.salt,
      machineId: options.machineId,
    })
    return {
      accountRef: resolved.accountRef ?? account.accountRef ?? target,
      label: account.label,
    }
  }
  return { accountRef: target, label: target }
}

export async function syncAccountsToApi(options: {
  homeDir: string
  machineId: string
  salt: string | null
  upsertAccount: (input: UpsertAccountInput) => Promise<Account | null>
  upsertInstance: (
    input: UpsertAccountInstanceInput
  ) => Promise<AccountInstance | null>
  now?: number
  readSignInFiles?: boolean
  showAccountNames?: boolean
}): Promise<{ accounts: number; instances: number; skipped: number }> {
  const config = await readAccountsConfig(options.homeDir)
  const resolvedRefs = new Map<string, string>()
  // Names need the setting that allows reading sign-in files as well.
  const sendNames =
    options.showAccountNames === true && options.readSignInFiles === true
  const clearNames =
    !sendNames && (await readAccountState(options.homeDir)).namesSent
  let namesSent = false
  let clearFailed = false
  let accountsCount = 0
  let instancesCount = 0
  let skipped = 0

  for (const account of Object.values(config.accounts)) {
    const firstInstance = Object.values(config.instances).find(
      (inst) => inst.accountKey === account.accountKey
    )
    const resolved = await resolveAccountEntryRef({
      homeDir: options.homeDir,
      account,
      instance: firstInstance,
      salt: options.salt,
      machineId: options.machineId,
      readMetadata: options.readSignInFiles === true,
    })
    const accountRef = resolved.accountRef
    if (!accountRef) {
      skipped += 1
      continue
    }
    const profile =
      options.readSignInFiles && firstInstance?.configDir
        ? await readAccountProfile(
            firstInstance.harness,
            expandConfigLocation(firstInstance.configDir, options.homeDir)
          )
        : {}
    const result = await options.upsertAccount({
      accountRef,
      providerKey: account.providerKey,
      label: account.label,
      kind: account.kind,
      ...(sendNames && profile.email && maskEmail(profile.email)
        ? { displayName: maskEmail(profile.email) }
        : clearNames
          ? { displayName: null }
          : {}),
      ...(account.visibility ? { visibility: account.visibility } : {}),
      ...(account.status ? { status: account.status } : {}),
      ...(account.planId !== undefined ? { planId: account.planId } : {}),
      ...(account.planLabel !== undefined || profile.planLabel
        ? { planLabel: account.planLabel ?? profile.planLabel }
        : {}),
      ...(account.renew !== undefined ? { renew: account.renew } : {}),
      ...(account.renewsAt !== undefined ? { renewsAt: account.renewsAt } : {}),
      ...(account.notes !== undefined ? { notes: account.notes } : {}),
    })
    if (result) {
      resolvedRefs.set(account.accountKey, result.accountRef)
      accountsCount += 1
      if (result.displayName) namesSent = true
    } else if (clearNames) clearFailed = true
  }
  if (sendNames && namesSent) await setNamesSent(options.homeDir, true)
  else if (clearNames && !clearFailed)
    await setNamesSent(options.homeDir, false)

  for (const instance of Object.values(config.instances)) {
    const account = lookupRecord(config.accounts, instance.accountKey)
    if (!account) {
      skipped += 1
      continue
    }
    const accountRef =
      resolvedRefs.get(instance.accountKey) ??
      (
        await resolveAccountEntryRef({
          homeDir: options.homeDir,
          account,
          instance,
          salt: options.salt,
          machineId: options.machineId,
          readMetadata: options.readSignInFiles === true,
        })
      ).accountRef
    if (!accountRef) {
      skipped += 1
      continue
    }
    const location = instance.configDir
      ? normalizeConfigLocation(instance.configDir, options.homeDir)
      : instance.apiKeyEnv
        ? `env:${instance.apiKeyEnv}`
        : instance.id
    const upserted = await options.upsertInstance({
      accountRef,
      machineId: options.machineId,
      harnessKey: instance.harness,
      configLocation: location,
      ...(instance.t3InstanceId !== undefined
        ? { t3InstanceId: instance.t3InstanceId }
        : {}),
      ...(options.now !== undefined ? { lastSeenAt: options.now } : {}),
    })
    if (upserted) instancesCount += 1
  }

  return { accounts: accountsCount, instances: instancesCount, skipped }
}
