import {
  DOCS_CONTRACT_COVERAGE_STATES,
  type DocsContractCoverageCounts,
  type DocsContractCoverageState,
} from '@876/projects/contracts'

export const COVERAGE_STATE_LABEL: Record<DocsContractCoverageState, string> = {
  missing: 'Missing',
  partial: 'Partial',
  current: 'Current',
  outdated: 'Outdated',
  unverified: 'Awaiting publication',
  excluded: 'Excluded',
}

/** Documented share: current items over everything not excluded. */
export function coveragePercent(counts: DocsContractCoverageCounts): number {
  const total = DOCS_CONTRACT_COVERAGE_STATES.filter(
    (state) => state !== 'excluded'
  ).reduce((sum, state) => sum + counts[state], 0)
  return total === 0 ? 100 : Math.round((counts.current / total) * 100)
}

/**
 * A publication's coverage (D11): how many of the contracts it documents
 * are current, partial, outdated, awaiting publication, missing or
 * excluded, counted from discovered entities.
 */
export function DocsCoveragePanel({
  counts,
  maintainHref,
}: {
  counts: DocsContractCoverageCounts
  /** Shown to maintainers: the coverage list in Maintain. */
  maintainHref?: string
}) {
  const shown = DOCS_CONTRACT_COVERAGE_STATES.filter(
    (state) => counts[state] > 0
  )
  if (shown.length === 0) return null
  return (
    <section
      aria-labelledby="docs-coverage"
      className="border-line mt-6 max-w-[76ch] rounded-lg border p-4"
      data-testid="docs-coverage-panel"
    >
      <h2 id="docs-coverage" className="text-fg text-small font-semibold">
        Coverage · {coveragePercent(counts)}% current
      </h2>
      <dl className="text-small mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
        {shown.map((state) => (
          <div key={state} className="flex justify-between gap-2">
            <dt className="text-fg-muted">{COVERAGE_STATE_LABEL[state]}</dt>
            <dd className="text-fg tabular-nums">{counts[state]}</dd>
          </div>
        ))}
      </dl>
      {maintainHref ? (
        <a
          href={maintainHref}
          className="text-caption mt-3 inline-block underline"
        >
          Open the coverage list
        </a>
      ) : null}
    </section>
  )
}
