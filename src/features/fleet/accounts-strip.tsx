import type { FleetStatus } from '@876/projects/contracts'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { AccountMachineChips, AccountPlanRow } from './account-card'
import { FleetBadge, type FleetTone } from './fleet-badge'
import {
  accountIsStale,
  bucketView,
  nextAvailableByFamily,
  type BucketState,
} from './fleet-model'
import { Card, CardContent } from '@/design-system/data/card'
import {
  formatAge,
  freshnessOf,
  planBucketNote,
  providerIdentity,
} from './fleet-view-model'

const STATE_LABEL: Record<BucketState, string> = {
  available: 'Available',
  exhausted: 'Out of quota',
  unknown: 'Unknown',
}
const STATE_TONE: Record<BucketState, FleetTone> = {
  available: 'good',
  exhausted: 'bad',
  unknown: 'neutral',
}

/** Accounts with their quota buckets, and when each model family can next run. */
export function AccountsStrip({
  fleet,
  now,
}: {
  fleet: FleetStatus
  now: number
}) {
  const families = nextAvailableByFamily(fleet, now)
  if (fleet.accounts.length === 0) return null
  return (
    <section aria-label="Accounts" className="space-y-3">
      <h2 className="text-fg text-heading font-medium">Accounts</h2>
      {families.length ? (
        <section aria-label="Next available">
          <h3 className="text-fg-muted text-caption mb-1 font-medium">
            Next available
          </h3>
          <ul className="text-small space-y-0.5" data-testid="next-available">
            {families.map((family) => (
              <li key={family.family} className="text-fg break-words">
                {family.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ul
        className="grid gap-4 @min-[40rem]:grid-cols-2"
        data-testid="accounts"
      >
        {fleet.accounts.map((account) => {
          const provider = providerIdentity(account.providerKey)
          const name = account.displayName || account.label
          const secondaryLabel = name === account.label ? null : account.label
          const stale = accountIsStale(account, now)
          const { observedAt } = freshnessOf(account, now)
          const buckets = account.windows.map((reading) => ({
            view: bucketView(reading, now),
            bucketNote: planBucketNote(account.plan, reading),
          }))
          return (
            <li key={account.accountRef} className="min-w-0">
              <Card className="h-full">
                <CardContent>
                  <article
                    aria-label={`Account ${account.label}`}
                    className="min-w-0 space-y-2"
                  >
                    <header className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="flex shrink-0" title={provider.name}>
                        <AiBrandIcon
                          iconKey={provider.iconKey}
                          name={provider.name}
                          size={20}
                        />
                        <span className="sr-only">{provider.name}</span>
                      </span>
                      <h3 className="text-fg text-heading min-w-0 truncate">
                        {name}
                      </h3>
                      {secondaryLabel ? (
                        <span className="text-fg-muted text-caption">
                          {secondaryLabel}
                        </span>
                      ) : null}
                      {observedAt !== null ? (
                        <span
                          className="text-fg-muted text-caption"
                          data-testid="account-reading-age"
                        >
                          read {formatAge(now - observedAt)} ago
                        </span>
                      ) : null}
                      {account.status === 'exhausted' ? (
                        <FleetBadge tone="bad">Out of quota</FleetBadge>
                      ) : null}
                      {stale ? (
                        <FleetBadge
                          tone="warn"
                          title="No recent reading for this account."
                        >
                          Stale
                        </FleetBadge>
                      ) : null}
                    </header>
                    <AccountPlanRow account={account} />
                    <AccountMachineChips
                      account={account}
                      machines={fleet.machines}
                    />
                    {buckets.length === 0 ? (
                      <p className="text-fg-muted text-caption">
                        No quota readings.
                      </p>
                    ) : (
                      <ul className="divide-divider divide-y">
                        {buckets.map(({ view: bucket, bucketNote }) => (
                          <li
                            key={bucket.key}
                            data-testid="bucket"
                            className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-2"
                          >
                            <span className="text-fg text-caption min-w-0 flex-1 truncate font-medium">
                              {bucket.bucket}
                            </span>
                            <FleetBadge tone={STATE_TONE[bucket.state]}>
                              {STATE_LABEL[bucket.state]}
                            </FleetBadge>
                            <p className="text-fg-muted text-caption w-full">
                              {bucket.window} · {bucket.usage}
                              {bucket.resetCountdown
                                ? ` · resets in ${bucket.resetCountdown}`
                                : ''}
                              {` · ${bucket.provenance}`}
                              {` · read ${formatAge(now - bucket.observedAt)} ago`}
                              {` · ${bucket.status}`}
                            </p>
                            {bucketNote ? (
                              <p
                                data-testid="window-bucket-note"
                                title={bucketNote.full}
                                className="text-fg-muted text-caption w-full truncate"
                              >
                                {bucketNote.summary}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
