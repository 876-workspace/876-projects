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
  isAccountRef,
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
import {
  maskEmail,
  readAccountProfile,
  readLatestCodexRolloutPlan,
} from './account-profile.js'
import {
  codexAccountReference,
  readAccountState,
  readGrokIdentity,
  setNamesSent,
  type AccountState,
} from './account-state.js'
import type { DetectedPlan } from './plan-label.js'
import { readMachineCredential } from './machine-monitor.js'
import { accountInstance } from './observer.js'
import type { InstallRoute } from './launch-target.js'
import { runningAsRoot } from './root-sandbox.js'

const SECRET_VALUE_PATTERNS = [
  /\b(?:sk|pk|rk)[-_](?:live|test|ant|proj)?[-_]?[A-Za-z0-9_-]{16,}\b/i,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
]

export function checkSecretLookingEnv(
  envMap: Record<string, string> | undefined
): string[] {
  if (!envMap) return []
  const warnings: string[] = []
  for (const [key, val] of Object.entries(envMap)) {
    if (!val || typeof val !== 'string') continue
    const looksLikeSecret =
      SECRET_VALUE_PATTERNS.some((pat) => pat.test(val)) ||
      (/(?:secret|token|password|api[_-]?key|credential)/i.test(key) &&
        val.length >= 8 &&
        !val.startsWith('/') &&
        !val.startsWith('.'))
    if (looksLikeSecret) {
      warnings.push(
        `Warning: env value for "${key}" looks like a secret. Keep secrets in an env file (mode 600) named by envFile, never as values.`
      )
    }
  }
  return warnings
}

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
  /** Path of an env file (mode 0600) holding the install's secrets. */
  envFile: z.string().min(1).max(500).optional(),
  apiKeyEnv: z.string().min(1).max(120).nullable().optional(),
  usageSource: z.enum(['vercel-ai-gateway']).optional(),
  t3InstanceId: z.string().min(1).max(200).nullable().optional(),
  confidence: z.enum(LIMIT_CONFIDENCES).optional(),
  runtime: z.enum(['process', 't3', 'rex']).optional(),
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
    if (instance.envFile) assertNoSecretText('envFile', instance.envFile)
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
    case 'grok':
      return 'xai'
    default:
      return harness
  }
}

/**
 * Stamp of a Grok `auth.json` from its size and mtime. Null when the file is
 * missing or signed out (`{}` is 2 bytes). The file is never opened.
 */
export async function grokAuthStamp(dir: string): Promise<string | null> {
  try {
    const info = await stat(join(dir, 'auth.json'))
    if (!info.isFile() || info.size <= 2) return null
    return `${info.size}:${info.mtimeMs}`
  } catch {
    return null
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

  if (input.harness === 'grok' || providerKey === 'xai') {
    const cached = await readGrokIdentity(input.homeDir, resolvedDir)
    const stamp = await grokAuthStamp(resolvedDir)
    const fresh = Boolean(cached && stamp && cached.stamp === stamp)
    return {
      providerKey: 'xai',
      kind: 'subscription',
      providerAccountId: null,
      hashIdentity: cached?.id ?? null,
      confidence: fresh ? 'high' : 'low',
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

/**
 * The reference every machine computes for one provider account. The identity
 * read from the sign-in decides it; a saved reference is used only when no
 * identity can be read, and only when it is a full reference.
 */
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
  const saved = isAccountRef(input.explicitAccountRef)
    ? input.explicitAccountRef
    : null
  const savedResult = {
    accountRef: saved,
    confidence: input.confidence ?? (saved ? 'high' : 'low'),
  } as const
  if (!input.salt) return savedResult
  const location = input.configLocation ?? input.accountKey
  const identity = input.hashIdentity ?? input.providerAccountId ?? null
  if (input.kind !== 'install') {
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
    if (saved) return savedResult
  }
  if (!input.machineId) return { accountRef: null, confidence: 'low' }
  return {
    accountRef: computeInstallAccountRef({
      salt: input.salt,
      providerKey: input.providerKey,
      machineId: input.machineId,
      configLocation: location,
    }),
    confidence: input.kind === 'install' ? (input.confidence ?? 'high') : 'low',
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

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

/**
 * Checks whether a harness config folder is signed in without ever opening
 * token files (`.credentials.json`, `auth.json`, `antigravity-oauth-token`).
 *
 * - Claude: `.claude.json` has `oauthAccount.accountUuid`.
 * - Antigravity: `antigravity-cli/antigravity-oauth-token` exists (stat only),
 *   or non-secret `google_accounts.json` names an active account.
 * - Codex: `auth.json` exists (stat only).
 * - Grok: `auth.json` is larger than 2 bytes (stat only; `{}` is signed out).
 * - OpenCode: install-scoped, so directory existence is sufficient.
 */
async function isConfigDirSignedIn(
  harness: string,
  resolvedDir: string
): Promise<boolean> {
  if (harness === 'opencode') return true

  if (harness === 'claude' || harness === 'claude-code') {
    const candidates = [join(resolvedDir, '.claude.json')]
    if (basename(resolvedDir) === '.claude') {
      candidates.push(join(dirname(resolvedDir), '.claude.json'))
    }
    for (const file of candidates) {
      const record = await readJsonRecord(file)
      if (!record) continue
      const oauth =
        record.oauthAccount && typeof record.oauthAccount === 'object'
          ? (record.oauthAccount as Record<string, unknown>)
          : null
      if (nonEmptyString(oauth?.accountUuid)) return true
    }
    return false
  }

  if (
    harness === 'codex' ||
    harness === 'codex-cli' ||
    harness === 'codex-app'
  ) {
    return isFile(join(resolvedDir, 'auth.json'))
  }

  if (harness === 'grok') return (await grokAuthStamp(resolvedDir)) !== null

  if (harness === 'agy' || harness === 'antigravity' || harness === 'gemini') {
    if (
      await isFile(
        join(resolvedDir, 'antigravity-cli', 'antigravity-oauth-token')
      )
    ) {
      return true
    }
    const record = await readJsonRecord(
      join(resolvedDir, 'google_accounts.json')
    )
    if (!record) return false
    return Boolean(
      nonEmptyString(record.googleAccountId) ??
      nonEmptyString(record.accountId) ??
      nonEmptyString(record.sub) ??
      nonEmptyString(record.active)
    )
  }

  return false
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

function grokVariantId(dirName: string): string {
  if (dirName === '.grok') return 'grok'
  const raw = dirName.replace(/^\.grok-/, '')
  const accountMatch = /^account(\d+)$/.exec(raw)
  if (accountMatch) return `grok${accountMatch[1]}`
  if (/^\d+$/.test(raw)) return `grok${raw}`
  return `grok-${raw}`
}

/** A Grok install with no principal yet is not given an install reference. */
function unidentifiedGrok(
  harness: string,
  identity: string | null,
  resolved: { accountRef: string | null; confidence: LimitConfidence }
): { accountRef: string | null; confidence: LimitConfidence } {
  if (harness === 'grok' && !identity)
    return { accountRef: null, confidence: 'low' }
  return resolved
}

function agyVariantLabel(id: string): string {
  const suffix = id.replace(/^agy/, '')
  return suffix ? `Antigravity ${suffix.replace(/^-/, '')}` : 'Antigravity'
}

/**
 * Infers an account label from an install's account-scoping env overrides
 * (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GROK_HOME`, or a non-default `HOME`
 * such as `~/agy2-home`) when `route.account` is omitted. Returns `null`
 * when the route uses the default home/config directory.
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
  if (harness === 'grok' && env.GROK_HOME?.trim()) {
    const dir = env.GROK_HOME.trim().replace(/\/+$/, '')
    if (dir && dir !== join(cleanHome, '.grok')) {
      return grokVariantId(basename(dir))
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

  // Grok: ~/.grok first, then ~/.grok-* variants
  const grokDirs = homeEntries
    .filter((name) => name === '.grok' || name.startsWith('.grok-'))
    .sort((a, b) =>
      a === '.grok' ? -1 : b === '.grok' ? 1 : a.localeCompare(b)
    )
  for (const dirName of grokDirs) {
    const full = join(host.homeDir, dirName)
    if (!(await isDirectory(full))) continue
    const id = grokVariantId(dirName)
    const suffix = id === 'grok' ? '' : ` ${id.replace(/^grok-?/, '')}`
    pushCandidate({
      id,
      label: `Grok${suffix}`,
      harness: 'grok',
      configDir: full,
    })
  }

  // Antigravity: ~/.gemini and ~/*-home/.gemini (e.g. ~/agy2-home/.gemini)
  if (await isDirectory(join(host.homeDir, '.gemini'))) {
    pushCandidate({
      id: 'agy',
      label: 'Antigravity',
      harness: 'agy',
      configDir: join(host.homeDir, '.gemini'),
    })
  }
  const agyHomes = homeEntries
    .filter((name) => name.endsWith('-home') && name.length > '-home'.length)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  for (const dirName of agyHomes) {
    const fullHome = join(host.homeDir, dirName)
    if (!(await isDirectory(fullHome))) continue
    const geminiDir = join(fullHome, '.gemini')
    if (!(await isDirectory(geminiDir))) continue
    const agyMatch = /^agy(\d*)-home$/.exec(dirName)
    const id = agyMatch
      ? agyMatch[1]
        ? `agy${agyMatch[1]}`
        : 'agy'
      : `agy-${dirName.slice(0, -'-home'.length)}`
    pushCandidate({
      id,
      label: agyVariantLabel(id),
      harness: 'agy',
      configDir: geminiDir,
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

  const results: DetectedAccountProposal[] = []
  for (const candidate of candidates) {
    const resolvedDir = expandConfigLocation(candidate.configDir, host.homeDir)
    if (!(await isConfigDirSignedIn(candidate.harness, resolvedDir))) {
      continue
    }
    const metadata = await readProviderAccountMetadata({
      harness: candidate.harness,
      configDir: candidate.configDir,
      homeDir: host.homeDir,
    })
    const resolved = unidentifiedGrok(
      candidate.harness,
      metadata.hashIdentity,
      resolveAccountRefFromParts({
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
    )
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

function formatDuplicatePair(
  primary: { accountKey: string; label: string },
  duplicate: { accountKey: string; label: string }
): [string, string] {
  if (primary.label !== duplicate.label) {
    return [primary.label, duplicate.label]
  }
  return [primary.accountKey, duplicate.accountKey]
}

function nextFreeInstanceId(
  instances: Record<string, LocalInstanceEntry>,
  preferredId: string
): string {
  if (!Object.hasOwn(instances, preferredId)) return preferredId
  let suffix = 2
  while (Object.hasOwn(instances, `${preferredId}-${suffix}`)) {
    suffix += 1
  }
  return `${preferredId}-${suffix}`
}

/**
 * Collapses local accounts that resolve to the same `accountRef` into one
 * account keeping all instances, logging one line per duplicate pair.
 */
export async function dedupeLocalAccounts(options: {
  homeDir: string
  config: AccountsConfig
  salt?: string | null
  machineId?: string | null
  log?: (message: string) => void
}): Promise<{
  changed: boolean
  duplicateLabelsByRef: Record<string, string[]>
}> {
  const { homeDir, config, salt, machineId, log } = options
  const accountKeys = Object.keys(config.accounts).sort()
  const primaryByRef = new Map<string, LocalAccountEntry>()
  const duplicateLabels = new Map<string, Set<string>>()
  let changed = false

  for (const key of accountKeys) {
    const account = config.accounts[key]
    if (!account) continue
    const firstInstance = Object.values(config.instances).find(
      (inst) => inst.accountKey === account.accountKey
    )
    const resolved = await resolveAccountEntryRef({
      homeDir,
      account,
      instance: firstInstance,
      salt,
      machineId,
      readMetadata: true,
    })
    const ref = resolved.accountRef
    if (!ref) continue
    const primary = primaryByRef.get(ref)
    if (!primary) {
      primaryByRef.set(ref, account)
      continue
    }
    const [a, b] = formatDuplicatePair(primary, account)
    log?.(`accounts: ${a} and ${b} are the same account`)
    let labels = duplicateLabels.get(ref)
    if (!labels) {
      labels = new Set<string>([a])
      duplicateLabels.set(ref, labels)
    }
    labels.add(b)
    for (const instance of Object.values(config.instances)) {
      if (instance.accountKey === account.accountKey) {
        instance.accountKey = primary.accountKey
      }
    }
    delete config.accounts[key]
    changed = true
  }

  const duplicateLabelsByRef: Record<string, string[]> = {}
  for (const [ref, labels] of duplicateLabels) {
    duplicateLabelsByRef[ref] = [...labels].sort()
  }
  return { changed, duplicateLabelsByRef }
}

/**
 * Claude refuses trusted launches as root, so a new Claude install on a root
 * machine takes the root sandbox setting its sibling Claude installs have.
 */
export function siblingRootSandbox(
  config: AccountsConfig,
  harness: string,
  isRoot: boolean = runningAsRoot()
): boolean {
  return (
    isRoot &&
    harness === 'claude' &&
    Object.values(config.instances).some(
      (instance) =>
        instance.harness === 'claude' && instance.rootSandbox === true
    )
  )
}

/** Whether a launch target's account names an install in this config. */
function hasInstallFor(config: AccountsConfig, account: string): boolean {
  return Object.values(config.instances).some(
    (instance) => instance.id === account || instance.accountKey === account
  )
}

/**
 * The accounts a launch resolves against. When the target names an account
 * with no install, detected signed-in installs are added and mapped first, so
 * a profile that references a new config directory works on first use.
 */
export async function readAccountsForLaunch(
  host: HostEnvironment,
  account?: string | null,
  options: { isRoot?: boolean } = {}
): Promise<AccountsConfig> {
  const config = await readAccountsConfig(host.homeDir)
  if (!account || hasInstallFor(config, account)) return config
  const applied = await applyDetectedAccounts(host, {
    ...(options.isRoot !== undefined ? { isRoot: options.isRoot } : {}),
  }).catch(() => null)
  return applied?.config ?? config
}

/**
 * Merges detected signed-in config folders into `~/.876/accounts.json`, keying
 * each missing instance to an existing account with the same `accountRef` when
 * present and collapsing duplicate local labels that resolve to one account.
 */
export async function applyDetectedAccounts(
  host: HostEnvironment,
  options: {
    proposals?: DetectedAccountProposal[]
    salt?: string | null
    machineId?: string | null
    log?: (message: string) => void
    isRoot?: boolean
  } = {}
): Promise<{
  config: AccountsConfig
  changed: boolean
  addedInstances: number
  duplicateLabelsByRef: Record<string, string[]>
}> {
  const config = await readAccountsConfig(host.homeDir)
  const cred =
    options.salt && options.machineId
      ? null
      : await readMachineCredential(host.homeDir)
  const salt = options.salt ?? cred?.accountRefSalt ?? null
  const machineIdValue = options.machineId ?? cred?.machineId ?? null

  const proposals =
    options.proposals ??
    (await detectAccounts(host, {
      salt,
      machineId: machineIdValue,
    }))

  const dedupeBefore = await dedupeLocalAccounts({
    homeDir: host.homeDir,
    config,
    salt,
    machineId: machineIdValue,
    log: options.log,
  })
  let changed = dedupeBefore.changed
  const duplicateLabels = new Map<string, Set<string>>(
    Object.entries(dedupeBefore.duplicateLabelsByRef).map(([ref, labels]) => [
      ref,
      new Set(labels),
    ])
  )

  const accountKeyByRef = new Map<string, string>()
  for (const key of Object.keys(config.accounts).sort()) {
    const account = config.accounts[key]!
    const firstInstance = Object.values(config.instances).find(
      (inst) => inst.accountKey === account.accountKey
    )
    const resolved = await resolveAccountEntryRef({
      homeDir: host.homeDir,
      account,
      instance: firstInstance,
      salt,
      machineId: machineIdValue,
      readMetadata: true,
    })
    if (resolved.accountRef && !accountKeyByRef.has(resolved.accountRef)) {
      accountKeyByRef.set(resolved.accountRef, account.accountKey)
    }
  }

  const existingInstanceByDir = new Map<string, LocalInstanceEntry>()
  for (const instance of Object.values(config.instances)) {
    if (!instance.configDir) continue
    existingInstanceByDir.set(
      `${instance.harness}:${normalizeConfigLocation(instance.configDir, host.homeDir)}`,
      instance
    )
  }

  let addedInstances = 0
  for (const item of proposals) {
    const loc = normalizeConfigLocation(item.configLocation, host.homeDir)
    const dirKey = `${item.harness}:${loc}`
    const existingInstance = existingInstanceByDir.get(dirKey)
    if (existingInstance) {
      const existingAccount = lookupRecord(
        config.accounts,
        existingInstance.accountKey
      )
      if (
        existingAccount &&
        !existingAccount.providerAccountId &&
        item.providerAccountId
      ) {
        existingAccount.providerAccountId = item.providerAccountId
        changed = true
      }
      continue
    }

    const matchedAccountKey = item.accountRef
      ? accountKeyByRef.get(item.accountRef)
      : undefined
    let targetAccountKey: string
    if (matchedAccountKey && config.accounts[matchedAccountKey]) {
      targetAccountKey = matchedAccountKey
      const primary = config.accounts[matchedAccountKey]!
      if (matchedAccountKey !== item.accountKey) {
        const [a, b] = formatDuplicatePair(primary, item)
        options.log?.(`accounts: ${a} and ${b} are the same account`)
        if (item.accountRef) {
          let labels = duplicateLabels.get(item.accountRef)
          if (!labels) {
            labels = new Set<string>([a])
            duplicateLabels.set(item.accountRef, labels)
          }
          labels.add(b)
        }
      }
    } else if (config.accounts[item.accountKey]) {
      targetAccountKey = item.accountKey
      if (item.accountRef && !accountKeyByRef.has(item.accountRef)) {
        accountKeyByRef.set(item.accountRef, targetAccountKey)
      }
    } else {
      targetAccountKey = item.accountKey
      config.accounts[targetAccountKey] = localAccountEntrySchema.parse({
        accountKey: item.accountKey,
        label: item.label,
        providerKey: item.providerKey,
        kind: item.kind,
        ...(item.providerAccountId
          ? { providerAccountId: item.providerAccountId }
          : {}),
      })
      if (item.accountRef) {
        accountKeyByRef.set(item.accountRef, targetAccountKey)
      }
      changed = true
    }

    const instanceId = nextFreeInstanceId(config.instances, item.id)
    const newInstance = localInstanceEntrySchema.parse({
      id: instanceId,
      harness: item.harness,
      accountKey: targetAccountKey,
      configDir: loc,
      confidence: item.confidence,
      ...(siblingRootSandbox(config, item.harness, options.isRoot)
        ? { rootSandbox: true }
        : {}),
    })
    config.instances[instanceId] = newInstance
    existingInstanceByDir.set(dirKey, newInstance)
    addedInstances += 1
    changed = true
  }

  const dedupeAfter = await dedupeLocalAccounts({
    homeDir: host.homeDir,
    config,
    salt,
    machineId: machineIdValue,
    log: options.log,
  })
  if (dedupeAfter.changed) changed = true
  for (const [ref, labels] of Object.entries(
    dedupeAfter.duplicateLabelsByRef
  )) {
    let set = duplicateLabels.get(ref)
    if (!set) {
      set = new Set<string>()
      duplicateLabels.set(ref, set)
    }
    for (const label of labels) set.add(label)
  }

  if (changed) {
    await writeAccountsConfig(host.homeDir, config)
  }

  const duplicateLabelsByRef: Record<string, string[]> = {}
  for (const [ref, labels] of duplicateLabels) {
    duplicateLabelsByRef[ref] = [...labels].sort()
  }
  return { config, changed, addedInstances, duplicateLabelsByRef }
}

/**
 * Registers an instance for every local account that has none, using the
 * config directory detection finds for the same account key: a
 * `~/.claude-account3` directory, or a route whose `CLAUDE_CONFIG_DIR`
 * points at it. Accounts that already have an instance are left untouched,
 * and nothing is invented for an account detection does not know.
 */
export async function attachDetectedInstances(
  host: HostEnvironment,
  config?: AccountsConfig,
  isRoot: boolean = runningAsRoot()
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
      ...(siblingRootSandbox(current, proposal.harness, isRoot)
        ? { rootSandbox: true }
        : {}),
    })
    changed = true
  }
  if (changed) await writeAccountsConfig(host.homeDir, current)
  return current
}

export type ResolvedAccountInfo = {
  /** Human-facing display label (`route.account ?? account.label ?? route.harness`). */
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
  // Confirmed in Grok's user guide: GROK_HOME overrides the config directory.
  grok: 'GROK_HOME',
}

/** `agy` reads `$HOME/.gemini`, so an install mapped to that directory runs with its parent as HOME. */
export const agyHomeOf = (dir: string): string =>
  basename(dir) === '.gemini' ? dirname(dir) : dir

/**
 * Env that points a launch at one saved install. A saved `~` config directory
 * is expanded when `homeDir` is known, so the tool never creates a literal
 * `~` directory in the working directory.
 */
export function installConfigEnv(
  harness: string,
  instance:
    | { configDir?: string | null; env?: Record<string, string> | null }
    | undefined,
  homeDir?: string
): Record<string, string> {
  const env = { ...(instance?.env ?? {}) }
  const variable = ACCOUNT_CONFIG_VARIABLES[harness]
  if (!variable || !instance?.configDir || env[variable]) return env
  const location =
    homeDir === undefined
      ? instance.configDir
      : expandConfigLocation(instance.configDir, homeDir)
  env[variable] = harness === 'agy' ? agyHomeOf(location) : location
  return env
}

/**
 * The route an install gives a launch: its harness, account, environment and
 * per-install settings. Model and effort come from the request, so none is set.
 */
export function installRouteOf(
  instance: LocalInstanceEntry,
  homeDir: string
): InstallRoute {
  const env = installConfigEnv(instance.harness, instance, homeDir)
  return {
    harness: instance.harness as InstallRoute['harness'],
    account: instance.accountKey,
    model: '',
    ...(Object.keys(env).length ? { env } : {}),
    ...(instance.envFile ? { envFile: instance.envFile } : {}),
    ...(instance.access ? { access: instance.access } : {}),
    ...(instance.rootSandbox !== undefined
      ? { rootSandbox: instance.rootSandbox }
      : {}),
    ...(instance.args ? { args: instance.args } : {}),
    ...(instance.minMemoryMb ? { minMemoryMb: instance.minMemoryMb } : {}),
    ...(instance.authCheck ? { authCheck: instance.authCheck } : {}),
    ...(instance.apiKeyEnv ? { apiKeyEnv: instance.apiKeyEnv } : {}),
    ...(instance.maxRuntimeMs ? { maxRuntimeMs: instance.maxRuntimeMs } : {}),
    ...(instance.runtime ? { runtime: instance.runtime } : {}),
    ...(instance.environmentUrl
      ? { environmentUrl: instance.environmentUrl }
      : {}),
    ...(instance.providerInstanceId
      ? { providerInstanceId: instance.providerInstanceId }
      : {}),
    ...(instance.workspaceStrategy
      ? { workspaceStrategy: instance.workspaceStrategy }
      : {}),
  }
}

/** Every install in `accounts.json` as a route, keyed by install id. */
export async function readInstallRoutes(
  homeDir: string
): Promise<Record<string, InstallRoute>> {
  const config = await readAccountsConfig(homeDir).catch(emptyAccountsConfig)
  return Object.fromEntries(
    Object.values(config.instances).map((instance) => [
      instance.id,
      installRouteOf(instance, homeDir),
    ])
  )
}

/** Unpinned multi-account installs could inherit the caller's provider login. */
export async function missingAccountConfig(
  host: HostEnvironment,
  route: InstallRoute
): Promise<string | null> {
  const variable = ACCOUNT_CONFIG_VARIABLES[route.harness]
  if (!variable || route.env?.[variable]?.trim() || route.runtime === 't3')
    return null
  const config = await readAccountsConfig(host.homeDir)
  const detected = await detectAccounts(host)
  const locations = new Set([
    ...detected
      .filter((item) => item.harness === route.harness)
      .map((item) => item.configLocation),
    ...Object.values(config.instances)
      .filter((item) => item.harness === route.harness && item.configDir)
      .map((item) => normalizeConfigLocation(item.configDir!, host.homeDir)),
  ])
  return locations.size > 1 ? variable : null
}

/** Accounts whose malformed saved reference was already logged by this process. */
const loggedMalformedRefs = new Set<string>()

function logMalformedRef(
  account: LocalAccountEntry,
  log: ((message: string) => void) | undefined
): void {
  if (!log || !account.accountRef || isAccountRef(account.accountRef)) return
  if (loggedMalformedRefs.has(account.accountKey)) return
  loggedMalformedRefs.add(account.accountKey)
  log(
    `accounts: ignoring the saved reference for ${account.accountKey}; it is not a full reference`
  )
}

/** Harnesses whose account identity is not personal, so it is read whatever the sign-in file setting says. */
const UNGATED_IDENTITY_HARNESSES = new Set(['claude', 'codex', 'grok'])

export async function resolveAccountEntryRef(input: {
  homeDir: string
  account: LocalAccountEntry
  instance?: LocalInstanceEntry
  salt?: string | null
  machineId?: string | null
  readMetadata?: boolean
  log?: (message: string) => void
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
    (input.readMetadata !== false ||
      UNGATED_IDENTITY_HARNESSES.has(input.instance.harness))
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
  logMalformedRef(input.account, input.log)
  return unidentifiedGrok(
    input.instance?.harness ?? '',
    hashIdentity,
    resolveAccountRefFromParts({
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
  )
}

/**
 * Resolves an InstallRoute into its human display label AND canonical
 * `accountRef`. Falls back to the route's display label when the machine is
 * un-enrolled and no explicit `accountRef` is stored.
 */
export async function resolveRouteAccount(
  host: HostEnvironment,
  route: InstallRoute,
  options: {
    env?: Record<string, string | undefined>
    salt?: string | null
    machineId?: string | null
    readOnly?: boolean
  } = {}
): Promise<ResolvedAccountInfo> {
  const inferredLabel = !route.account
    ? inferAccountLabelFromEnv(route.harness, route.env, host.homeDir)
    : null
  const fallbackLabel = route.account ?? inferredLabel ?? route.harness
  const config = await readAccountsConfig(host.homeDir)
    .then((loaded) =>
      options.readOnly
        ? loaded
        : attachDetectedInstances(host, loaded).catch(() => loaded)
    )
    .catch(emptyAccountsConfig)
  const mergedEnv = { ...(options.env ?? {}), ...(route.env ?? {}) }
  const dirFromEnv = accountInstance(route.harness, mergedEnv, host.homeDir)

  const harnessInstances = Object.values(config.instances).filter(
    (entry) => entry.harness === route.harness
  )
  const normalizedDir = dirFromEnv
    ? normalizeConfigLocation(dirFromEnv, host.homeDir)
    : null
  const instance =
    (normalizedDir && route.runtime !== 't3'
      ? harnessInstances.find(
          (entry) =>
            entry.configDir &&
            normalizeConfigLocation(entry.configDir, host.homeDir) ===
              normalizedDir
        )
      : undefined) ??
    (route.account
      ? harnessInstances.find(
          (entry) =>
            (entry.id === route.account ||
              entry.accountKey === route.account) &&
            (route.runtime === 't3' ||
              !route.env?.[ACCOUNT_CONFIG_VARIABLES[route.harness]!] ||
              !entry.configDir)
        )
      : undefined) ??
    (!route.account && !inferredLabel
      ? harnessInstances.find((entry) => entry.id === route.harness)
      : undefined)

  const account =
    (instance
      ? lookupRecord(config.accounts, instance.accountKey)
      : undefined) ??
    (route.account
      ? lookupRecord(config.accounts, route.account)
      : undefined) ??
    (route.account
      ? Object.values(config.accounts).find(
          (entry) =>
            entry.accountRef === route.account || entry.label === route.account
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
      label: route.account ?? account.label,
      accountRef: resolved.accountRef ?? fallbackLabel,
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
      harness: route.harness,
      configDir: dirFromEnv,
      homeDir: host.homeDir,
    })
    const resolved = unidentifiedGrok(
      route.harness,
      metadata.hashIdentity,
      resolveAccountRefFromParts({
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
    )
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
      accountRef: resolved.accountRef ?? target,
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
      accountRef: resolved.accountRef ?? target,
      label: account.label,
    }
  }
  return { accountRef: target, label: target }
}

/**
 * The plan name the provider reports for an account, from the first source
 * that has one. It outranks a saved `planLabel`; a chosen `planId` outranks both.
 */
export async function detectAccountPlanLabel(input: {
  homeDir: string
  accountRef: string | null
  accountKey: string
  instance?: LocalInstanceEntry
  /** The install's profile, when the caller has already read it. */
  profile?: { planLabel?: string }
  state?: AccountState
  detectedPlans?: Record<string, DetectedPlan>
}): Promise<string | undefined> {
  const configDir = input.instance?.configDir
    ? expandConfigLocation(input.instance.configDir, input.homeDir)
    : null
  const profile =
    input.profile ??
    (input.instance && configDir
      ? await readAccountProfile(input.instance.harness, configDir, {
          includeEmail: false,
        })
      : {})
  if (profile.planLabel) return profile.planLabel
  const state = input.state ?? (await readAccountState(input.homeDir))
  for (const plans of [input.detectedPlans, state.detectedPlans]) {
    const plan =
      (input.accountRef ? plans?.[input.accountRef] : undefined) ??
      plans?.[input.accountKey]
    if (plan) return plan.label
  }
  if (input.instance?.harness === 'codex' && configDir)
    return (await readLatestCodexRolloutPlan(configDir)) ?? undefined
  return undefined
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
  detectedPlans?: Record<string, DetectedPlan>
  host?: HostEnvironment
  log?: (message: string) => void
}): Promise<{ accounts: number; instances: number; skipped: number }> {
  const host: HostEnvironment = options.host ?? {
    homeDir: options.homeDir,
    platform: process.platform,
    pathDirs: [],
    pathSeparator: process.platform === 'win32' ? ';' : ':',
  }
  const { config } = await applyDetectedAccounts(host, {
    salt: options.salt,
    machineId: options.machineId,
    log: options.log,
  })
  const resolvedRefs = new Map<string, string>()
  const accountState = await readAccountState(options.homeDir)
  // Names need the setting that allows reading sign-in files as well.
  const sendNames =
    options.showAccountNames === true && options.readSignInFiles === true
  const clearNames = !sendNames && accountState.namesSent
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
      log: options.log,
    })
    const accountRef = resolved.accountRef
    if (!accountRef) {
      skipped += 1
      continue
    }
    // Plan detection reads only non-secret metadata and runs on every sync
    // whether or not `readSignInFiles` is set; email still follows `readSignInFiles`.
    const expandedConfigDir = firstInstance?.configDir
      ? expandConfigLocation(firstInstance.configDir, options.homeDir)
      : null
    const route =
      firstInstance && expandedConfigDir
        ? await readAccountProfile(firstInstance.harness, expandedConfigDir, {
            includeEmail: options.readSignInFiles === true,
          })
        : {}
    const detectedPlanLabel = await detectAccountPlanLabel({
      homeDir: options.homeDir,
      accountRef,
      accountKey: account.accountKey,
      instance: firstInstance,
      profile: route,
      state: accountState,
      detectedPlans: options.detectedPlans,
    })
    const result = await options.upsertAccount({
      accountRef,
      providerKey: account.providerKey,
      label: account.label,
      kind: account.kind,
      ...(sendNames && route.email && maskEmail(route.email)
        ? { displayName: maskEmail(route.email) }
        : clearNames
          ? { displayName: null }
          : {}),
      ...(account.visibility ? { visibility: account.visibility } : {}),
      ...(account.status ? { status: account.status } : {}),
      ...(account.planId !== undefined ? { planId: account.planId } : {}),
      ...(account.planLabel !== undefined || detectedPlanLabel
        ? { planLabel: detectedPlanLabel ?? account.planLabel }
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
