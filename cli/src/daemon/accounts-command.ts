import {
  ACCOUNT_KINDS,
  ACCOUNT_STATUSES,
  ACCOUNT_VISIBILITIES,
  type AccountKind,
  type AccountStatus,
  type AccountVisibility,
  INVALID_ACCOUNT_REF_MESSAGE,
  isAccountRef,
} from '@876/projects/accounts'
import { LIMIT_STATES, type LimitState } from '@876/projects/usage-ledger'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { HostEnvironment } from '../env.js'
import {
  applyDetectedAccounts,
  assertNoSecretText,
  assertSafeEnvMap,
  assertSafeEnvVarName,
  attachDetectedInstances,
  siblingRootSandbox,
  defaultProviderForHarness,
  detectAccountPlanLabel,
  detectAccounts,
  expandConfigLocation,
  localInstanceEntrySchema,
  mapLocalInstance,
  readAccountsConfig,
  readProviderAccountMetadata,
  resolveAccountEntryRef,
  resolveAccountTargetRef,
  syncAccountsToApi,
  upsertLocalAccount,
  writeAccountsConfig,
  type LocalAccountEntry,
  type LocalInstanceEntry,
} from './accounts.js'
import {
  commandAccountKeepAlive,
  type AccountKeepAliveDeps,
} from './accounts-keepalive-command.js'
import { importProfiles } from './import-profiles.js'
import { machineId } from './machine.js'
import { readMachineCredential } from './machine-monitor.js'
import { UsageLedger, type LedgerRowInput } from './usage-ledger.js'
import {
  createUsageDependencies,
  type UsageStepDeps,
} from './usage-preflight.js'

export interface AccountsOutput {
  log(message: string): void
}

export interface AccountsCommandDeps {
  /** Whether the process runs as root; defaults to the real user id. */
  isRoot?: boolean
  keepAlive?: AccountKeepAliveDeps
  now?: () => number
  usage?: UsageStepDeps
  resolveProjectApi?: (homeDir: string) => Promise<{
    projects: {
      delivery: {
        accounts: {
          upsert: (
            orgId: string,
            body: never
          ) => Promise<{ data: unknown; error: unknown }>
          upsertInstance: (
            orgId: string,
            body: never
          ) => Promise<{ data: unknown; error: unknown }>
          claim: (
            orgId: string,
            accountRef: string
          ) => Promise<{ data: unknown; error: unknown }>
        }
        usage: {
          recordLimits: (
            orgId: string,
            body: never
          ) => Promise<{ data: unknown; error: unknown }>
        }
      }
    }
    organizationId: string
  } | null>
}

function flagValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name)
  if (index < 0 || index + 1 >= args.length) return undefined
  return args[index + 1]
}

function flagValues(args: string[], name: string): string[] {
  const values: string[] = []
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === name && i + 1 < args.length) {
      values.push(args[i + 1]!)
      i += 1
    }
  }
  return values
}

function parseTimestampInput(raw: string | undefined): number | null {
  if (!raw) return null
  if (/^\d+$/.test(raw)) return Number(raw)
  const ms = Date.parse(raw)
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid timestamp: "${raw}"`)
  }
  return Math.floor(ms / 1000)
}

function parseDurationSeconds(raw: string): number {
  if (/^\d+$/.test(raw)) return Number(raw)
  let total = 0
  let matched = false
  for (const part of raw.matchAll(/(\d+)\s*([dhms])/gi)) {
    matched = true
    const amount = Number(part[1])
    const unit = part[2]!.toLowerCase()
    total +=
      unit === 'd'
        ? amount * 86400
        : unit === 'h'
          ? amount * 3600
          : unit === 'm'
            ? amount * 60
            : amount
  }
  if (!matched) {
    throw new Error(`Invalid duration: "${raw}"`)
  }
  return total
}

function accountsUsage(out: AccountsOutput): number {
  out.log(
    'Usage: eight76 accounts <list|add|map|link|claim|disable|enable|detect|set-window|keepalive|import-profiles> [options]'
  )
  return 2
}

async function resolveDefaultProjectApi(homeDir: string) {
  const { resolveDelegationApi } = await import('./delegations.js')
  const api = await resolveDelegationApi(homeDir)
  return api
    ? { projects: api.projects, organizationId: api.organizationId }
    : null
}

type AccountsApi = NonNullable<
  Awaited<ReturnType<NonNullable<AccountsCommandDeps['resolveProjectApi']>>>
>

async function syncToApi(
  api: AccountsApi,
  options: { homeDir: string; machineId: string; salt: string; now: number }
): Promise<void> {
  const { machineConfig } = await import('./machine.js')
  const fleet = (await machineConfig(options.homeDir)).fleet
  await syncAccountsToApi({
    ...options,
    readSignInFiles: fleet?.readSignInFiles,
    showAccountNames: fleet?.showAccountNames,
    upsertAccount: async (input) =>
      (
        await api.projects.delivery.accounts.upsert(
          api.organizationId,
          input as never
        )
      ).data as never,
    upsertInstance: async (input) =>
      (
        await api.projects.delivery.accounts.upsertInstance(
          api.organizationId,
          input as never
        )
      ).data as never,
  })
}

async function upsertServerAccount(
  api: AccountsApi,
  homeDir: string,
  accountRef: string,
  entry: LocalAccountEntry,
  instance: LocalInstanceEntry | undefined
) {
  const planLabel =
    (await detectAccountPlanLabel({
      homeDir,
      accountRef,
      accountKey: entry.accountKey,
      instance,
    })) ?? entry.planLabel
  return api.projects.delivery.accounts.upsert(api.organizationId, {
    accountRef,
    providerKey: entry.providerKey,
    label: entry.label,
    kind: entry.kind,
    ...(entry.visibility ? { visibility: entry.visibility } : {}),
    ...(entry.status ? { status: entry.status } : {}),
    ...(entry.planId !== undefined ? { planId: entry.planId } : {}),
    ...(planLabel ? { planLabel } : {}),
    ...(entry.renew ? { renew: entry.renew } : {}),
    ...(entry.notes ? { notes: entry.notes } : {}),
  } as never)
}

export async function commandAccounts(
  env: HostEnvironment,
  out: AccountsOutput,
  args: string[],
  deps: AccountsCommandDeps = {}
): Promise<number> {
  const [subcommand, ...rest] = args
  const json = rest.includes('--json')
  const nowSeconds = () => deps.now?.() ?? Math.floor(Date.now() / 1000)
  const getProjectApi = deps.resolveProjectApi ?? resolveDefaultProjectApi

  try {
    switch (subcommand) {
      case 'import-profiles': {
        const lines = await importProfiles(env, rest.includes('--dry-run'))
        for (const line of lines) out.log(line)
        return 0
      }

      case 'list': {
        const config = await attachDetectedInstances(env)
        const cred = await readMachineCredential(env.homeDir)
        const machine = cred?.machineId ?? null
        const salt = cred?.accountRefSalt ?? null

        const accounts = await Promise.all(
          Object.values(config.accounts).map(async (account) => {
            const instances = Object.values(config.instances).filter(
              (instance) => instance.accountKey === account.accountKey
            )
            const resolved = await resolveAccountEntryRef({
              homeDir: env.homeDir,
              account,
              instance: instances[0],
              salt,
              machineId: machine,
            })
            return {
              ...account,
              accountRef: resolved.accountRef,
              confidence: resolved.confidence,
              instances,
            }
          })
        )

        if (json) {
          out.log(JSON.stringify({ accounts }, null, 2))
          return 0
        }
        if (accounts.length === 0) {
          out.log('No accounts configured in ~/.876/accounts.json.')
          return 0
        }
        for (const account of accounts) {
          out.log(
            `${account.accountKey}: ${account.label} (${account.providerKey}, ${account.kind}, ${account.status ?? 'active'}, confidence=${account.confidence}${account.accountRef ? `, ref=${account.accountRef}` : ''})`
          )
          for (const instance of account.instances) {
            const loc = instance.configDir
              ? `config=${instance.configDir}`
              : instance.apiKeyEnv
                ? `env=${instance.apiKeyEnv}`
                : 'unmapped'
            out.log(
              `  instance ${instance.id}: harness=${instance.harness} ${loc}${instance.t3InstanceId ? ` t3=${instance.t3InstanceId}` : ''}`
            )
          }
        }
        return 0
      }

      case 'add': {
        const accountKey = rest.find((arg) => !arg.startsWith('-'))
        const providerKey = flagValue(rest, '--provider')
        if (!accountKey || !providerKey) {
          out.log(
            'Usage: eight76 accounts add <accountKey> --provider <providerKey> [--label <label>] [--kind <subscription|api|install>] [--provider-account-id <id>] [--account-ref <ref>] [--plan <planLabel>] [--status <status>] [--renew <renew>] [--visibility <private|organization>] [--notes <text>] [--json]'
          )
          return 2
        }
        const label = flagValue(rest, '--label') ?? accountKey
        const kindRaw = (flagValue(rest, '--kind') ??
          'subscription') as AccountKind
        if (!ACCOUNT_KINDS.includes(kindRaw)) {
          out.log(
            `Invalid kind "${kindRaw}". Expected: ${ACCOUNT_KINDS.join(', ')}.`
          )
          return 2
        }
        const statusRaw = flagValue(rest, '--status') as
          AccountStatus | undefined
        if (statusRaw && !ACCOUNT_STATUSES.includes(statusRaw)) {
          out.log(
            `Invalid status "${statusRaw}". Expected: ${ACCOUNT_STATUSES.join(', ')}.`
          )
          return 2
        }
        const visibilityRaw = flagValue(rest, '--visibility') as
          AccountVisibility | undefined
        if (visibilityRaw && !ACCOUNT_VISIBILITIES.includes(visibilityRaw)) {
          out.log(
            `Invalid visibility "${visibilityRaw}". Expected: ${ACCOUNT_VISIBILITIES.join(', ')}.`
          )
          return 2
        }
        const providerAccountId =
          flagValue(rest, '--provider-account-id') ?? null
        const explicitRef = flagValue(rest, '--account-ref') ?? null
        if (rest.includes('--account-ref') && !isAccountRef(explicitRef)) {
          out.log(INVALID_ACCOUNT_REF_MESSAGE)
          return 1
        }
        const planLabel = flagValue(rest, '--plan') ?? null
        const renew = flagValue(rest, '--renew') ?? null
        const notes = flagValue(rest, '--notes') ?? null
        assertNoSecretText('accountKey', accountKey)
        assertNoSecretText('providerKey', providerKey)
        assertNoSecretText('label', label)
        if (providerAccountId)
          assertNoSecretText('providerAccountId', providerAccountId)
        if (explicitRef) assertNoSecretText('accountRef', explicitRef)

        const entry = {
          accountKey,
          label,
          providerKey,
          kind: kindRaw,
          ...(visibilityRaw ? { visibility: visibilityRaw } : {}),
          ...(statusRaw ? { status: statusRaw } : {}),
          ...(providerAccountId ? { providerAccountId } : {}),
          ...(explicitRef ? { accountRef: explicitRef } : {}),
          ...(planLabel ? { planLabel } : {}),
          ...(renew ? { renew } : {}),
          ...(notes ? { notes } : {}),
        }
        const saved = await attachDetectedInstances(
          env,
          await upsertLocalAccount(env, entry)
        )
        const instance = Object.values(saved.instances).find(
          (item) => item.accountKey === entry.accountKey
        )

        const cred = await readMachineCredential(env.homeDir)
        const resolved = await resolveAccountEntryRef({
          homeDir: env.homeDir,
          account: entry,
          instance,
          salt: cred?.accountRefSalt ?? null,
          machineId: cred?.machineId ?? null,
        })
        if (resolved.accountRef) {
          const api = await getProjectApi(env.homeDir).catch(() => null)
          if (api) {
            await upsertServerAccount(
              api,
              env.homeDir,
              resolved.accountRef,
              entry,
              instance
            ).catch(() => null)
          }
        }
        if (json) {
          out.log(
            JSON.stringify({
              account: entry,
              accountRef: resolved.accountRef,
              confidence: resolved.confidence,
            })
          )
        } else {
          out.log(`Account "${accountKey}" saved.`)
        }
        return 0
      }

      case 'map': {
        const instanceId = rest.find((arg) => !arg.startsWith('-'))
        const harness = flagValue(rest, '--harness')
        const accountKey = flagValue(rest, '--account')
        if (!instanceId || !harness || !accountKey) {
          out.log(
            'Usage: eight76 accounts map <instanceId> --harness <harness> --account <accountKey> [--config-dir <path>] [--env <VAR_NAME|KEY=VALUE>] [--api-key-env <VAR_NAME>] [--usage-source <vercel-ai-gateway>] [--env-file <path>] [--t3-instance <id>] [--provider <providerKey>] [--label <label>] [--kind <subscription|api|install>] [--provider-account-id <id>] [--link-id <uuid> --confirm-same-login] [--root-sandbox|--no-root-sandbox] [--json]'
          )
          return 2
        }
        const configDirFlag = flagValue(rest, '--config-dir') ?? null
        let linkId: string | undefined
        if (
          rest.includes('--link-id') ||
          rest.includes('--confirm-same-login')
        ) {
          const parsed = z.uuid().safeParse(flagValue(rest, '--link-id'))
          if (
            !parsed.success ||
            !rest.includes('--confirm-same-login') ||
            harness !== 'agy' ||
            !configDirFlag
          ) {
            out.log(
              'For agy account linking, pass --config-dir, --link-id <uuid> and --confirm-same-login.'
            )
            return 2
          }
          linkId = parsed.data.toLowerCase()
        }
        const t3InstanceId = flagValue(rest, '--t3-instance') ?? null
        let apiKeyEnv = flagValue(rest, '--api-key-env') ?? null
        const envFlags = flagValues(rest, '--env')
        const envMap: Record<string, string> = {}
        for (const rawEnv of envFlags) {
          const eq = rawEnv.indexOf('=')
          if (eq === -1) {
            assertSafeEnvVarName('env', rawEnv)
            apiKeyEnv = rawEnv
          } else {
            const key = rawEnv.slice(0, eq)
            const value = rawEnv.slice(eq + 1)
            assertSafeEnvVarName('env', key)
            envMap[key] = value
          }
        }
        if (apiKeyEnv) assertSafeEnvVarName('apiKeyEnv', apiKeyEnv)
        assertSafeEnvMap('map', envMap)
        if (configDirFlag) assertNoSecretText('configDir', configDirFlag)
        if (t3InstanceId) assertNoSecretText('t3InstanceId', t3InstanceId)
        const envFile = flagValue(rest, '--env-file')
        if (envFile) assertNoSecretText('envFile', envFile)
        let usageSource: LocalInstanceEntry['usageSource']
        if (rest.includes('--usage-source')) {
          const allowed = localInstanceEntrySchema.shape.usageSource.unwrap()
          const parsed = allowed.safeParse(flagValue(rest, '--usage-source'))
          if (!parsed.success) {
            out.log(
              `Invalid usage source. Expected: ${allowed.options.join(', ')}.`
            )
            return 2
          }
          usageSource = parsed.data
        }

        const config = await readAccountsConfig(env.homeDir)
        // Settings carry over only for the same harness and account, so one
        // account's key never follows an install to another.
        const saved = config.instances[instanceId]
        const kept =
          saved?.harness === harness && saved.accountKey === accountKey
            ? saved
            : undefined
        const configDir = configDirFlag ?? kept?.configDir ?? null
        apiKeyEnv ??= kept?.apiKeyEnv ?? null
        let account = config.accounts[accountKey]
        const providerFlag = flagValue(rest, '--provider')
        const explicitProviderId =
          flagValue(rest, '--provider-account-id') ?? null
        if (explicitProviderId) {
          assertNoSecretText('providerAccountId', explicitProviderId)
        }
        const metadata = configDir
          ? await readProviderAccountMetadata({
              harness,
              configDir,
              homeDir: env.homeDir,
            })
          : null

        if (
          linkId &&
          (explicitProviderId ||
            metadata?.hashIdentity ||
            account?.providerAccountId ||
            account?.accountRef ||
            (account &&
              (account.kind !== 'subscription' ||
                account.providerKey !== metadata?.providerKey)) ||
            (providerFlag && providerFlag !== metadata?.providerKey) ||
            (flagValue(rest, '--kind') &&
              flagValue(rest, '--kind') !== 'subscription') ||
            (account?.linkId && account.linkId !== linkId))
        ) {
          out.log(
            'The confirmed link requires an agy subscription without a provider ID or a conflicting account reference.'
          )
          return 2
        }
        if (!account) {
          const providerKey =
            providerFlag ??
            metadata?.providerKey ??
            defaultProviderForHarness(harness)
          const kindRaw = flagValue(rest, '--kind') as AccountKind | undefined
          if (kindRaw && !ACCOUNT_KINDS.includes(kindRaw)) {
            out.log(
              `Invalid kind "${kindRaw}". Expected: ${ACCOUNT_KINDS.join(', ')}.`
            )
            return 2
          }
          const kind: AccountKind =
            kindRaw ??
            (apiKeyEnv || harness === 'openrouter'
              ? 'api'
              : (metadata?.kind ?? 'subscription'))
          account = {
            accountKey,
            label: flagValue(rest, '--label') ?? accountKey,
            providerKey,
            kind,
            ...((explicitProviderId ?? metadata?.providerAccountId)
              ? {
                  providerAccountId:
                    explicitProviderId ?? metadata?.providerAccountId,
                }
              : {}),
          }
        }
        if (linkId) account = { ...account, linkId }

        const confidence =
          explicitProviderId ||
          metadata?.providerAccountId ||
          account.providerAccountId
            ? 'high'
            : (metadata?.confidence ??
              (account.kind === 'install' ? 'high' : 'low'))

        // Claude refuses trusted launches as root unless the install sets
        // rootSandbox; a new Claude install follows its siblings by default.
        const rootSandbox = rest.includes('--no-root-sandbox')
          ? undefined
          : rest.includes('--root-sandbox') ||
            (kept?.rootSandbox ??
              (siblingRootSandbox(config, harness, deps.isRoot) || undefined))
        const instanceEntry: LocalInstanceEntry = {
          ...kept,
          id: instanceId,
          harness,
          accountKey,
          ...(configDir ? { configDir } : {}),
          ...(Object.keys(envMap).length > 0
            ? { env: { ...kept?.env, ...envMap } }
            : {}),
          ...(apiKeyEnv ? { apiKeyEnv } : {}),
          ...(t3InstanceId ? { t3InstanceId } : {}),
          ...(usageSource ? { usageSource } : {}),
          ...(envFile ? { envFile } : {}),
          rootSandbox,
          confidence,
        }
        await mapLocalInstance(
          env,
          instanceEntry,
          linkId || !config.accounts[accountKey] ? account : undefined
        )

        const cred = await readMachineCredential(env.homeDir)
        const salt = cred?.accountRefSalt ?? null
        const resolved = await resolveAccountEntryRef({
          homeDir: env.homeDir,
          account,
          instance: instanceEntry,
          salt,
          machineId: cred?.machineId ?? null,
        })
        if (salt && cred?.machineId) {
          const api = await getProjectApi(env.homeDir).catch(() => null)
          if (api) {
            await syncToApi(api, {
              homeDir: env.homeDir,
              machineId: cred.machineId,
              salt,
              now: nowSeconds(),
            }).catch(() => null)
          }
        }

        const mcp = await ensureMappedInstallMcp(
          env,
          harness,
          configDir ? expandConfigLocation(configDir, env.homeDir) : null
        )
        if (json) {
          out.log(
            JSON.stringify({
              account,
              instance: instanceEntry,
              ...(mcp ? { mcp } : {}),
              ...(resolved.accountRef
                ? {
                    accountRef: resolved.accountRef,
                    confidence: resolved.confidence,
                  }
                : {}),
            })
          )
        } else {
          out.log(
            `Mapped instance "${instanceId}" (${harness}) -> account "${accountKey}".`
          )
          if (mcp?.note) out.log(mcp.note)
        }
        return 0
      }

      case 'link': {
        const accountKey = rest[0]?.startsWith('-') ? undefined : rest[0]
        const linkFlag = flagValue(rest, '--link')
        const parsed = z.uuid().safeParse(linkFlag)
        if (!accountKey || (rest.includes('--link') && !parsed.success)) {
          // TODO(guidance): help text saying that linking confirms both installs use the same sign-in, and to pass the printed link ID on the other machine.
          out.log(
            'Usage: eight76 accounts link <accountKey> [--link <linkId>] [--json]'
          )
          return 2
        }
        const config = await attachDetectedInstances(env)
        const account = config.accounts[accountKey]
        if (!account) {
          out.log(
            `Unknown account "${accountKey}". Add it first with eight76 accounts add or pass --provider.`
          )
          return 1
        }
        const requested = parsed.success ? parsed.data.toLowerCase() : undefined
        if (
          account.providerKey !== 'google' ||
          account.kind !== 'subscription' ||
          account.providerAccountId ||
          account.accountRef ||
          (account.linkId && requested && account.linkId !== requested)
        ) {
          out.log(
            'The confirmed link requires an agy subscription without a provider ID or a conflicting account reference.'
          )
          return 2
        }
        const linkId = requested ?? account.linkId ?? randomUUID()
        const linked = { ...account, linkId }
        await upsertLocalAccount(env, linked)
        const cred = await readMachineCredential(env.homeDir)
        const salt = cred?.accountRefSalt ?? null
        const resolved = await resolveAccountEntryRef({
          homeDir: env.homeDir,
          account: linked,
          instance: Object.values(config.instances).find(
            (item) => item.accountKey === accountKey
          ),
          salt,
          machineId: cred?.machineId ?? null,
        })
        if (salt && cred?.machineId) {
          const api = await getProjectApi(env.homeDir).catch(() => null)
          if (api) {
            await syncToApi(api, {
              homeDir: env.homeDir,
              machineId: cred.machineId,
              salt,
              now: nowSeconds(),
            }).catch(() => null)
          }
        }
        out.log(
          json
            ? JSON.stringify({
                account: linked,
                linkId,
                accountRef: resolved.accountRef,
              })
            : `Link ID: ${linkId}`
        )
        return 0
      }

      case 'claim': {
        const accountKey = rest.find((arg) => !arg.startsWith('-'))
        if (!accountKey) {
          out.log('Usage: eight76 accounts claim <accountKey> [--json]')
          return 2
        }
        const config = await attachDetectedInstances(env)
        const account = config.accounts[accountKey]
        if (!account) {
          out.log(
            `Unknown account "${accountKey}". Add it first with eight76 accounts add or pass --provider.`
          )
          return 1
        }
        const cred = await readMachineCredential(env.homeDir)
        const resolved = await resolveAccountEntryRef({
          homeDir: env.homeDir,
          account,
          instance: Object.values(config.instances).find(
            (item) => item.accountKey === accountKey
          ),
          salt: cred?.accountRefSalt ?? null,
          machineId: cred?.machineId ?? null,
        })
        const api = resolved.accountRef
          ? await getProjectApi(env.homeDir).catch(() => null)
          : null
        if (!resolved.accountRef || !api) {
          out.log(
            `Could not claim "${accountKey}": no account reference or no 876 connection.`
          )
          return 1
        }
        const claimed = (await api.projects.delivery.accounts.claim(
          api.organizationId,
          resolved.accountRef
        )) as { error?: { message?: string } | null }
        if (claimed.error) {
          out.log(claimed.error.message ?? `Could not claim "${accountKey}".`)
          return 1
        }
        out.log(
          json
            ? JSON.stringify({ accountRef: resolved.accountRef, claimed: true })
            : `Account "${accountKey}" is yours.`
        )
        return 0
      }

      case 'disable':
      case 'enable': {
        const accountKey = rest.find((arg) => !arg.startsWith('-'))
        if (!accountKey) {
          out.log(`Usage: eight76 accounts ${subcommand} <accountKey> [--json]`)
          return 2
        }
        const config = await attachDetectedInstances(env)
        const account = config.accounts[accountKey]
        if (!account) {
          out.log(
            `Unknown account "${accountKey}". Add it first with eight76 accounts add or pass --provider.`
          )
          return 1
        }
        const status: AccountStatus =
          subcommand === 'disable' ? 'disabled' : 'active'
        const entry = { ...account, status }
        await upsertLocalAccount(env, entry)
        const cred = await readMachineCredential(env.homeDir)
        const instance = Object.values(config.instances).find(
          (item) => item.accountKey === accountKey
        )
        const resolved = await resolveAccountEntryRef({
          homeDir: env.homeDir,
          account: entry,
          instance,
          salt: cred?.accountRefSalt ?? null,
          machineId: cred?.machineId ?? null,
        })
        let synced = false
        let failure: string | null = null
        if (resolved.accountRef) {
          const api = await getProjectApi(env.homeDir).catch(() => null)
          if (api) {
            const result = await upsertServerAccount(
              api,
              env.homeDir,
              resolved.accountRef,
              entry,
              instance
            ).catch((error: unknown) => ({ data: null, error }))
            synced = !result.error
            failure =
              (result.error as { message?: string } | null)?.message ?? null
          }
        }
        if (json) {
          out.log(
            JSON.stringify({
              account: entry,
              accountRef: resolved.accountRef,
              synced,
            })
          )
        } else {
          // TODO(guidance): message for a status saved on this machine that has not reached the server.
          out.log(
            `Account "${accountKey}" saved (status=${status}, synced=${synced}).`
          )
          if (failure) out.log(failure)
        }
        return synced ? 0 : 1
      }

      case 'detect': {
        const apply = rest.includes('--apply')
        const cred = await readMachineCredential(env.homeDir)
        const salt = flagValue(rest, '--salt') ?? cred?.accountRefSalt ?? null
        const machineIdOpt =
          flagValue(rest, '--machine-id') ??
          cred?.machineId ??
          (apply ? await machineId(env.homeDir) : null)
        const proposed = await detectAccounts(env, {
          salt,
          machineId: machineIdOpt,
        })

        if (apply) {
          await applyDetectedAccounts(env, {
            proposals: proposed,
            salt,
            machineId: machineIdOpt,
            log: json ? undefined : (line) => out.log(line),
            ...(deps.isRoot !== undefined ? { isRoot: deps.isRoot } : {}),
          })

          if (salt && machineIdOpt) {
            const api = await getProjectApi(env.homeDir).catch(() => null)
            if (api) {
              await syncToApi(api, {
                homeDir: env.homeDir,
                machineId: machineIdOpt,
                salt,
                now: nowSeconds(),
              }).catch(() => null)
            }
          }
        }

        if (json) {
          // The identity string only derives the reference; it is never printed.
          const printable = proposed.map(
            ({ hashIdentity: _identity, ...item }) => item
          )
          out.log(
            JSON.stringify({ proposed: printable, applied: apply }, null, 2)
          )
          return 0
        }
        if (proposed.length === 0) {
          out.log('No harness accounts detected.')
          return 0
        }
        for (const item of proposed) {
          out.log(
            `${item.id}: harness=${item.harness} provider=${item.providerKey} kind=${item.kind} location=${item.configLocation} confidence=${item.confidence}${item.accountRef ? ` ref=${item.accountRef}` : ''}`
          )
        }
        if (apply) {
          out.log(
            `Saved ${proposed.length} detected entries to ~/.876/accounts.json.`
          )
        }
        return 0
      }

      case 'set-window': {
        const target = rest.find((arg) => !arg.startsWith('-'))
        const harness = flagValue(rest, '--harness')
        const bucket = flagValue(rest, '--bucket')
        const windowKind = flagValue(rest, '--window')
        if (!target || !harness || !bucket || !windowKind) {
          out.log(
            'Usage: eight76 accounts set-window <accountKeyOrRef> --harness <harness> --bucket <bucket> --window <windowKind> [--state <available|exhausted>] [--used <n>] [--limit <n>] [--used-percent <n>] [--unit <unit>] [--scope <scope>] [--raw-id <id>] [--scope-model <model>] [--resets-at <unix|iso>] [--resets-in <seconds|duration>] [--observed-at <unix|iso>] [--json]'
          )
          return 2
        }
        const now =
          parseTimestampInput(flagValue(rest, '--observed-at')) ?? nowSeconds()
        const resetsInRaw = flagValue(rest, '--resets-in')
        const resetsAt =
          parseTimestampInput(flagValue(rest, '--resets-at')) ??
          (resetsInRaw ? now + parseDurationSeconds(resetsInRaw) : null)
        const usedRaw = flagValue(rest, '--used')
        const limitRaw = flagValue(rest, '--limit')
        const usedPercentRaw = flagValue(rest, '--used-percent')
        const used = usedRaw !== undefined ? Number(usedRaw) : null
        const limit = limitRaw !== undefined ? Number(limitRaw) : null
        if (used !== null && !Number.isFinite(used)) {
          out.log(`Invalid --used value "${usedRaw}".`)
          return 2
        }
        if (limit !== null && !Number.isFinite(limit)) {
          out.log(`Invalid --limit value "${limitRaw}".`)
          return 2
        }
        const usedPercent =
          usedPercentRaw !== undefined
            ? Number(usedPercentRaw)
            : used !== null && limit !== null && limit > 0
              ? Math.min(100, Math.max(0, (used / limit) * 100))
              : null
        if (usedPercent !== null && !Number.isFinite(usedPercent)) {
          out.log(`Invalid --used-percent value "${usedPercentRaw}".`)
          return 2
        }
        const stateRaw = flagValue(rest, '--state') as LimitState | undefined
        if (stateRaw !== undefined && !LIMIT_STATES.includes(stateRaw)) {
          out.log(
            `Invalid --state value "${stateRaw}". Expected: ${LIMIT_STATES.join(', ')}.`
          )
          return 2
        }
        const state: LimitState =
          stateRaw ??
          ((usedPercent !== null && usedPercent >= 100) ||
          (limit !== null && limit > 0 && used !== null && used >= limit)
            ? 'exhausted'
            : 'available')
        const scope = flagValue(rest, '--scope') ?? 'account'
        const rawId = flagValue(rest, '--raw-id') ?? null
        const scopeModel = flagValue(rest, '--scope-model') ?? null
        const unit = flagValue(rest, '--unit') ?? null
        assertNoSecretText('harness', harness)
        assertNoSecretText('bucket', bucket)
        assertNoSecretText('windowKind', windowKind)
        assertNoSecretText('scope', scope)
        if (rawId) assertNoSecretText('rawId', rawId)
        if (scopeModel) assertNoSecretText('scopeModel', scopeModel)
        if (unit) assertNoSecretText('unit', unit)

        const { accountRef, label } = await resolveAccountTargetRef(
          env.homeDir,
          target
        )
        const row: LedgerRowInput = {
          harnessKey: harness,
          accountRef,
          bucket,
          windowKind,
          windowMinutes: null,
          scope,
          rawId,
          scopeModel,
          unit,
          used,
          limit,
          state,
          provenance: 'manual',
          confidence: 'high',
          usedPercent,
          resetsAt,
          observedAt: now,
        }

        if (deps.usage) {
          await deps.usage.ledger.record([row])
        } else {
          const api = await getProjectApi(env.homeDir).catch(() => null)
          const id = await machineId(env.homeDir)
          if (api) {
            const usageDeps = createUsageDependencies({
              host: env,
              machineId: id,
              projects: api.projects as never,
              organizationId: api.organizationId,
            })
            await usageDeps.ledger.record([row])
          } else {
            const ledger = new UsageLedger({
              homeDir: env.homeDir,
              now: () => now * 1000,
            })
            await ledger.record([row])
          }
        }

        if (json) {
          out.log(JSON.stringify({ account: label, accountRef, window: row }))
        } else {
          out.log(
            `Recorded manual ${windowKind} window for ${label} (${harness}/${bucket}): ${state}${usedPercent !== null ? ` (${usedPercent}%)` : ''}.`
          )
        }
        return 0
      }

      case 'keepalive':
        return await commandAccountKeepAlive(env, out, rest, deps.keepAlive)

      default:
        return accountsUsage(out)
    }
  } catch (error) {
    out.log(error instanceof Error ? error.message : String(error))
    return 1
  }
}

/** The variable that points each harness at its own config directory. */
const CONFIG_DIR_ENV: Record<string, string> = {
  claude: 'CLAUDE_CONFIG_DIR',
  codex: 'CODEX_HOME',
}

/**
 * Makes a newly mapped install start its workers with the 876 tools: the 876
 * MCP server is registered in the install's own config directory.
 */
export async function ensureMappedInstallMcp(
  env: HostEnvironment,
  harness: string,
  configDir: string | null
): Promise<{ status: string; note: string | null } | null> {
  const variable = CONFIG_DIR_ENV[harness]
  if (!configDir || !variable) return null
  const { ensureInstallMcpTools } = await import('./preflight.js')
  const result = await ensureInstallMcpTools(
    { harness, env: { [variable]: configDir } },
    configDir,
    env
  ).catch(() => null)
  if (!result) return null
  return {
    status: result.registeredAt ? 'registered-now' : result.status,
    note: result.registeredAt
      ? `Registered the 876 MCP server in ${result.registeredAt}.`
      : result.warning,
  }
}
