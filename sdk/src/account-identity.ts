/**
 * The one rule for which fleet entries are the same account. The server, fleet
 * status, usage, the board, the fleet context and the daemon all use it.
 *
 * - Two entries are one account when their references match. A 12-character
 *   reference matches the full reference it starts, when only one does.
 * - An entry with no plan, reading or reader is an install that is not linked.
 *   It shows once, under the one account of its provider and label.
 * - Two accounts with different full references are never joined because their
 *   labels match.
 */
import type { FleetAccount } from './machines.js'
import {
  currentUsageReadings,
  usageReadingAge,
  usageWindowStatus,
  type UsageLimitReading,
} from './usage-ledger.js'

const FULL_REF = /^[0-9a-f]{64}$/
const SHORT_REF = /^[0-9a-f]{12}$/

/** Provider keys some installs report under their harness name. */
const PROVIDER_OF_HARNESS: Record<string, string> = {
  claude: 'anthropic',
  'claude-code': 'anthropic',
  codex: 'openai',
  'codex-cli': 'openai',
  'codex-app': 'openai',
  agy: 'google',
  antigravity: 'google',
  gemini: 'google',
}

export function accountProviderKey(providerKey: string): string {
  return PROVIDER_OF_HARNESS[providerKey] ?? providerKey
}

/** Whether two references name one account, one of them possibly shortened. */
export function sameAccountRef(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (!a || !b) return false
  if (a === b) return true
  const [short, full] = a.length < b.length ? [a, b] : [b, a]
  return SHORT_REF.test(short) && FULL_REF.test(full) && full.startsWith(short)
}

/** Expands a 12-character reference to the one known full reference it starts. */
export function accountRefResolver(
  known: readonly { accountRef: string; providerKey?: string | null }[]
): (accountRef: string, providerKey?: string | null) => string {
  const full = known
    .filter((entry) => FULL_REF.test(entry.accountRef))
    .map((entry) => ({
      accountRef: entry.accountRef,
      provider: entry.providerKey
        ? accountProviderKey(entry.providerKey)
        : null,
    }))
  return (accountRef, providerKey) => {
    if (!SHORT_REF.test(accountRef)) return accountRef
    const provider = providerKey ? accountProviderKey(providerKey) : null
    const matches = new Set(
      full
        .filter(
          (entry) =>
            entry.accountRef.startsWith(accountRef) &&
            (!provider || !entry.provider || entry.provider === provider)
        )
        .map((entry) => entry.accountRef)
    )
    return matches.size === 1 ? [...matches][0]! : accountRef
  }
}

/**
 * The reading to keep when two stand for one window: the newest, except that a
 * newer one whose latest read failed never hides another that is still fresh.
 */
export function preferUsageReading<
  T extends Pick<
    UsageLimitReading,
    'observedAt' | 'unreadableReason' | 'unreadableAt' | 'cleared'
  >,
>(current: T, next: T, now: number): T {
  const failed = (row: T) =>
    usageWindowStatus(row, now).status === 'unreadable'
  if (next.observedAt === current.observedAt) {
    if (next.cleared !== current.cleared) return next.cleared ? next : current
    return failed(current) && !failed(next) ? next : current
  }
  const [newer, older] =
    next.observedAt > current.observedAt ? [next, current] : [current, next]
  return failed(newer) &&
    !failed(older) &&
    !usageReadingAge(older.observedAt, now).stale
    ? older
    : newer
}

/** Every reference an account row answers to. */
function accountRefs(account: FleetAccount): string[] {
  return [
    account.accountRef,
    ...(account.aliasRefs ?? []),
    ...(account.unlinkedInstalls ?? []).map((install) => install.accountRef),
  ]
}

/** The account row a reference belongs to, including shortened references. */
export function findFleetAccount(
  accounts: readonly FleetAccount[],
  accountRef: string
): FleetAccount | undefined {
  const exact =
    accounts.find((account) => account.accountRef === accountRef) ??
    accounts.find((account) => accountRefs(account).includes(accountRef))
  if (exact) return exact
  const matches = accounts.filter((account) =>
    accountRefs(account).some((ref) => sameAccountRef(ref, accountRef))
  )
  return matches.length === 1 ? matches[0] : undefined
}

/** An entry the provider is known to answer for: a plan, a reading or a reader. */
function linked(account: FleetAccount, now: number): boolean {
  if (account.kind === 'install') return false
  return Boolean(
    account.plan?.name ||
    account.planLabel?.trim() ||
    account.status === 'disabled' ||
    account.windows.some((row) => !row.cleared) ||
    (account.collector && account.collector.expiresAt > now)
  )
}

const newestObservation = (account: FleetAccount) =>
  Math.max(0, ...account.windows.map((row) => row.observedAt))

const unique = <T>(values: readonly T[]) => [...new Set(values)]

function mergeReadings(
  members: readonly FleetAccount[],
  accountRef: string,
  now: number
): UsageLimitReading[] {
  const windows = new Map<string, UsageLimitReading>()
  for (const row of members.flatMap((member) => member.windows)) {
    const key = JSON.stringify([
      row.harnessKey,
      row.bucket,
      row.windowKind,
      row.scopeModel,
    ])
    const known = windows.get(key)
    const reading = { ...row, accountRef }
    windows.set(
      key,
      known ? preferUsageReading(known, reading, now) : reading
    )
  }
  return currentUsageReadings([...windows.values()])
}

function mergeHistory(members: readonly FleetAccount[]) {
  const series = new Map<string, NonNullable<FleetAccount['history']>[number]>()
  for (const entry of members.flatMap((member) => member.history ?? [])) {
    const key = JSON.stringify([
      entry.harnessKey,
      entry.bucket,
      entry.windowKind,
      entry.scopeModel,
    ])
    const known = series.get(key)
    series.set(key, {
      ...entry,
      points: [...(known?.points ?? []), ...entry.points].sort(
        (a, b) => a[0] - b[0]
      ),
    })
  }
  return [...series.values()]
}

/** One row from the entries of an account and the installs not linked to it. */
function joinAccount(
  members: readonly FleetAccount[],
  unlinked: readonly FleetAccount[],
  canonicalRef: string | null,
  now: number
): FleetAccount {
  const ordered = [...members].sort(
    (a, b) =>
      Number(b.accountRef === canonicalRef) -
        Number(a.accountRef === canonicalRef) ||
      newestObservation(b) - newestObservation(a) ||
      a.accountRef.localeCompare(b.accountRef)
  )
  const lead = ordered[0]!
  const accountRef = canonicalRef ?? lead.accountRef
  if (
    members.length === 1 &&
    !unlinked.length &&
    lead.accountRef === accountRef
  )
    return lead

  const aliasRefs = unique(
    ordered.flatMap((member) => [
      member.accountRef,
      ...(member.aliasRefs ?? []),
    ])
  ).filter((ref) => ref !== accountRef)
  const unlinkedInstalls = [
    ...ordered.flatMap((member) => member.unlinkedInstalls ?? []),
    ...unlinked.flatMap((entry) => [
      { accountRef: entry.accountRef, machines: entry.machines },
      ...(entry.unlinkedInstalls ?? []),
    ]),
  ]
  const merged: FleetAccount = {
    ...lead,
    accountRef,
    machines: unique(ordered.flatMap((member) => member.machines)).sort(),
    ...(aliasRefs.length ? { aliasRefs } : {}),
    ...(unlinkedInstalls.length ? { unlinkedInstalls } : {}),
  }
  if (members.length === 1) return merged

  const windows = mergeReadings(ordered, accountRef, now)
  const installs = new Map(
    ordered
      .flatMap((member) => member.installs ?? [])
      .map((install) => [JSON.stringify(Object.values(install)), install])
  )
  const duplicateLabels = unique(
    ordered.flatMap((member) => member.duplicateLabels ?? [])
  ).sort()
  const statuses = ordered.map((member) => member.status)
  const active = statuses.filter((status) => status !== 'disabled')
  const opens = ordered.flatMap((member) => member.nextAvailableAt ?? [])
  const collectors = ordered.flatMap((member) => member.collector ?? [])
  const history = mergeHistory(ordered)
  const used = (row: UsageLimitReading) =>
    row.state === 'exhausted' ? 101 : (row.usedPercent ?? -1)
  return {
    ...merged,
    displayName:
      ordered.find((member) => member.displayName)?.displayName ?? null,
    planLabel: ordered.find((member) => member.planLabel)?.planLabel ?? null,
    plan: ordered.find((member) => member.plan)?.plan ?? null,
    status: !active.length
      ? 'disabled'
      : active.includes('suspended')
        ? 'suspended'
        : active.includes('exhausted')
          ? 'exhausted'
          : 'active',
    ...(installs.size ? { installs: [...installs.values()] } : {}),
    ...(duplicateLabels.length ? { duplicateLabels } : {}),
    windows,
    tightestWindow: [...windows].sort((a, b) => used(b) - used(a))[0] ?? null,
    suspendedModels: unique(
      ordered.flatMap((member) => member.suspendedModels)
    ).sort(),
    stale: ordered.every((member) => member.stale),
    nextAvailableAt: opens.length ? Math.max(...opens) : null,
    collector:
      collectors.find((collector) => collector.expiresAt > now) ?? null,
    ...(history.length ? { history } : {}),
    // Readiness belongs to the joined readings; readers derive it again.
    readiness: undefined,
  }
}

/**
 * One row per account. Merging rows that are already merged returns them
 * unchanged.
 */
export function mergeFleetAccounts(
  accounts: readonly FleetAccount[],
  now = Math.floor(Date.now() / 1000)
): FleetAccount[] {
  const resolve = accountRefResolver(
    accounts.flatMap((account) =>
      [account.accountRef, ...(account.aliasRefs ?? [])].map((accountRef) => ({
        accountRef,
        providerKey: account.providerKey,
      }))
    )
  )
  const identities = new Map<string, FleetAccount[]>()
  for (const account of accounts) {
    const ref = resolve(account.accountRef, account.providerKey)
    identities.set(ref, [...(identities.get(ref) ?? []), account])
  }

  type Identity = { ref: string; entries: FleetAccount[] }
  const names = new Map<string, { linked: Identity[]; bare: Identity[] }>()
  for (const [ref, entries] of identities) {
    const first = entries[0]!
    const key = `${accountProviderKey(first.providerKey)}\0${first.label.trim().toLowerCase()}`
    const name = names.get(key) ?? { linked: [], bare: [] }
    names.set(key, name)
    name[
      entries.some((entry) => linked(entry, now)) ? 'linked' : 'bare'
    ].push({ ref, entries })
  }

  return [...names.values()].flatMap(({ linked: accounts, bare }) => {
    if (accounts.length === 1)
      return joinAccount(
        accounts[0]!.entries,
        bare.flatMap((identity) => identity.entries),
        accounts[0]!.ref,
        now
      )
    // With no single account to sit under, installs that carry no sign-in of
    // their own are one row; a full reference of a sign-in stays its own.
    const anonymous = ({ ref, entries }: Identity) =>
      !FULL_REF.test(ref) || entries.every((entry) => entry.kind === 'install')
    const installs = bare.filter(anonymous)
    return [
      ...[...accounts, ...bare.filter((identity) => !anonymous(identity))].map(
        (identity) => joinAccount(identity.entries, [], identity.ref, now)
      ),
      ...(installs.length
        ? [
            joinAccount(
              installs.flatMap((identity) => identity.entries),
              [],
              installs.length === 1 ? installs[0]!.ref : null,
              now
            ),
          ]
        : []),
    ]
  })
}
