import type { ProjectsClient } from '@876/projects'
import { daemonPaths } from '@876/projects/agent-daemon'
import { sameAccountRef } from '@876/projects'
import {
  DEFAULT_KEEP_ALIVE_SETTINGS,
  keepAliveSettingsSchema,
  type KeepAliveSettings,
} from '@876/projects/accounts'

import type { HostEnvironment } from '../env.js'
import { resolveAccountTargetRef } from './accounts.js'
import {
  createBucketMap,
  readBucketOverrides,
  suggestedPings,
  type BucketMap,
} from './buckets.js'
import { resolveDelegationApi } from './delegations.js'
import {
  defaultOfferedModels,
  listKeepAliveAccounts,
  type KeepAliveAccount,
} from './keepalive.js'
import { readMachineCredential } from './machine-monitor.js'

export const ACCOUNT_KEEPALIVE_USAGE =
  'Usage: eight76 accounts keepalive <account> [--enable|--disable] [--policy after-reset|schedule|before-work] [--model <m>] [--effort <e>] [--at HH:MM ...] [--json]'

export interface AccountKeepAliveDeps {
  api?: () => Promise<{
    projects: ProjectsClient
    organizationId: string
  } | null>
  accounts?: () => Promise<KeepAliveAccount[]>
  offeredModels?: (account: KeepAliveAccount) => Promise<string[] | null>
  buckets?: BucketMap
}

export type KeepAliveArgs =
  | { target: string; changes: Partial<KeepAliveSettings>; json: boolean }
  | { error: string }

export function parseKeepAliveArgs(args: readonly string[]): KeepAliveArgs {
  const usage = { error: ACCOUNT_KEEPALIVE_USAGE }
  const [target, ...flags] = args
  if (!target || target.startsWith('-')) return usage
  const changes: Record<string, unknown> = {}
  const times: string[] = []
  let json = false
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i]!
    const value = () => {
      const next = flags[i + 1]
      if (next === undefined || next.startsWith('-')) return null
      i++
      return next
    }
    if (flag === '--json') json = true
    else if (flag === '--enable' || flag === '--disable') {
      const enabled = flag === '--enable'
      if (changes.enabled !== undefined && changes.enabled !== enabled)
        return usage
      changes.enabled = enabled
    } else if (
      flag === '--policy' ||
      flag === '--model' ||
      flag === '--effort'
    ) {
      const next = value()
      if (next === null) return usage
      changes[flag.slice(2)] = next
    } else if (flag === '--at') {
      let next = value()
      if (next === null) return usage
      while (next !== null) {
        times.push(next)
        next = value()
      }
      changes.schedule = times
    } else return usage
  }
  const parsed = keepAliveSettingsSchema.partial().safeParse(changes)
  return parsed.success ? { target, changes: parsed.data, json } : usage
}

function describeSettings(label: string, settings: KeepAliveSettings): string {
  return `${label}: enabled=${settings.enabled ? 'yes' : 'no'} policy=${settings.policy} model=${settings.model ?? '-'} effort=${settings.effort ?? '-'} at=${settings.schedule.join(',') || '-'}`
}

export async function commandAccountKeepAlive(
  host: HostEnvironment,
  out: { log(message: string): void },
  args: readonly string[],
  deps: AccountKeepAliveDeps = {}
): Promise<number> {
  const parsed = parseKeepAliveArgs(args)
  if ('error' in parsed) {
    out.log(parsed.error)
    return 2
  }
  const { target, changes, json } = parsed
  const api = await (deps.api ?? (() => resolveDelegationApi(host.homeDir)))()
  if (!api) {
    out.log('No 876 connection.')
    return 1
  }
  const credential = await readMachineCredential(host.homeDir)
  const resolved = await resolveAccountTargetRef(host.homeDir, target, {
    salt: credential?.accountRefSalt ?? null,
    machineId: credential?.machineId ?? null,
  })
  const reachable = await (
    deps.accounts ?? (() => listKeepAliveAccounts(host))
  )()
  const local =
    reachable.find((entry) =>
      sameAccountRef(entry.accountRef, resolved.accountRef)
    ) ??
    (resolved.accountRef === target
      ? reachable.find((entry) => entry.name === target)
      : undefined)
  const accountRef = local?.accountRef ?? resolved.accountRef
  const label = local?.display ?? resolved.label
  const account = await api.projects.delivery.accounts.retrieve(
    api.organizationId,
    accountRef
  )
  if (!account.data) {
    out.log(account.error?.message ?? 'Account not found.')
    return 1
  }
  const current = account.data.keepAlive ?? DEFAULT_KEEP_ALIVE_SETTINGS
  const buckets =
    deps.buckets ?? createBucketMap(readBucketOverrides(host.homeDir))
  const harness = local?.harness ?? account.data.instances[0]?.harnessKey
  const suggestions = harness ? suggestedPings(buckets, harness) : []

  if (!Object.keys(changes).length) {
    if (json) {
      out.log(
        JSON.stringify({
          accountRef,
          keepAlive: current,
          suggestedPing: suggestions,
        })
      )
      return 0
    }
    out.log(describeSettings(label, current))
    for (const suggestion of suggestions) {
      out.log(
        `Suggested for ${suggestion.bucket}: --model ${suggestion.model}${suggestion.effort ? ` --effort ${suggestion.effort}` : ''}`
      )
    }
    return 0
  }

  const next = keepAliveSettingsSchema.parse({ ...current, ...changes })
  let checked = false
  if (changes.model && local) {
    const offeredModels =
      deps.offeredModels ??
      defaultOfferedModels(daemonPaths(host.homeDir, process.env).dir, () =>
        Math.floor(Date.now() / 1000)
      )
    const offered = await offeredModels(local).catch(() => null)
    if (offered?.length) {
      if (!offered.includes(changes.model)) {
        out.log(
          `Model ${changes.model} is not offered. Offered: ${offered.join(', ')}`
        )
        return 1
      }
      checked = true
    }
  }
  const saved = await api.projects.delivery.accounts.updateKeepAlive(
    api.organizationId,
    accountRef,
    next
  )
  if (!saved.data) {
    out.log(saved.error?.message ?? 'The setting was not saved.')
    return 1
  }
  const modelChecked = checked || saved.data.offeredModelsRecorded
  if (json) {
    out.log(
      JSON.stringify({
        accountRef,
        keepAlive: saved.data.keepAlive,
        ...(changes.model ? { modelChecked } : {}),
      })
    )
    return 0
  }
  out.log(describeSettings(label, saved.data.keepAlive))
  if (changes.model && !modelChecked)
    out.log('No offered models recorded; the model was not checked.')
  return 0
}
