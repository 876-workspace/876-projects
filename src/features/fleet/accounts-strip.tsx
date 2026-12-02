import type { FleetStatus } from '@876/projects/contracts'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { FleetBadge, type FleetTone } from './fleet-badge'
import {
  accountIsStale,
  bucketView,
  nextAvailableByFamily,
  type BucketState,
} from './fleet-model'
import { formatAge, freshnessOf } from './fleet-view-model'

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
      <h2 className="text-fg text-base font-semibold">Accounts</h2>
      {families.length ? (
        <section aria-label="Next available">
          <h3 className="text-fg-muted mb-1 text-xs font-medium">
            Next available
          </h3>
          <ul className="space-y-0.5 text-sm" data-testid="next-available">
            {families.map((family) => (
              <li key={family.family} className="text-fg break-words">
                {family.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ul
        className="grid gap-3 @min-[40rem]:grid-cols-2"
        data-testid="accounts"
      >
        {fleet.accounts.map((account) => {
          const stale = accountIsStale(account, now)
          const { observedAt } = freshnessOf(account, now)
          const buckets = account.windows.map((reading) =>
            bucketView(reading, now)
          )
          return (
            <li key={account.accountRef} className="min-w-0">
              <ProjectsCard>
                <article
                  aria-label={`Account ${account.label}`}
                  className="min-w-0 space-y-2"
                >
                  <header className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="text-fg min-w-0 truncate text-sm font-semibold">
                      {account.label}
                    </h3>
                    <span className="text-fg-muted text-xs">
                      {account.providerKey}
                    </span>
                    {account.planLabel ? (
                      <FleetBadge tone="neutral">{account.planLabel}</FleetBadge>
                    ) : null}
                    {observedAt !== null ? (
                      <span
                        className="text-fg-muted text-xs"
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
                  {buckets.length === 0 ? (
                    <p className="text-fg-muted text-xs">No quota readings.</p>
                  ) : (
                    <ul className="divide-line divide-y">
                      {buckets.map((bucket) => (
                        <li
                          key={bucket.key}
                          data-testid="bucket"
                          className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-2"
                        >
                          <span className="text-fg min-w-0 flex-1 truncate text-xs">
                            {bucket.bucket}
                          </span>
                          <FleetBadge tone={STATE_TONE[bucket.state]}>
                            {STATE_LABEL[bucket.state]}
                          </FleetBadge>
                          <p className="text-fg-muted w-full text-xs">
                            {bucket.window} · {bucket.usage}
                            {bucket.resetCountdown
                              ? ` · resets in ${bucket.resetCountdown}`
                              : ''}
                            {` · ${bucket.provenance}`}
                            {` · read ${formatAge(now - bucket.observedAt)} ago`}
                            {bucket.stale ? ' · stale' : ''}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              </ProjectsCard>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
