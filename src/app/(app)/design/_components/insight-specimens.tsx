'use client'

import {
  InsightBreakdown,
  InsightGrid,
  InsightList,
  InsightProgress,
  InsightTile,
  InsightValue,
  InsightZeroSummary,
  metricInsight,
  type InsightState,
} from '@/design-system/insights'
import {
  insightResult,
  insightSegments,
  insightUnavailable,
} from '@/design-system/data/dashboard-charts/insight-results.fixture'

const states: InsightState[] = [
  { kind: 'loading' },
  { kind: 'ready' },
  { kind: 'empty', message: 'No issues yet' },
  { kind: 'error', message: 'Could not load', onRetry: () => {} },
  { kind: 'unavailable', reason: 'Turned off for this organization' },
  { kind: 'stale', asOf: '9:30 AM' },
]

export function InsightSpecimens() {
  const metric = metricInsight(insightResult, {
    label: 'active users',
    direction: 'up-is-good',
  })
  const unavailable = metricInsight(insightUnavailable, {
    label: 'signups',
    direction: 'up-is-good',
  })
  return (
    <div className="space-y-6">
      {(['light', 'dark'] as const).map((theme) => (
        <div
          key={theme}
          className={`${theme === 'dark' ? 'dark' : ''} bg-panel text-fg space-y-4 p-4`}
        >
          <h3 className="text-heading">
            {theme === 'light' ? 'Light' : 'Dark'}
          </h3>
          {(['360px', '100%'] as const).map((width) => (
            <div
              key={width}
              style={{ maxWidth: width }}
              className="min-w-0 space-y-3"
            >
              <p className="text-small text-fg-muted">
                {width === '360px' ? 'Phone' : 'Desktop'}
              </p>
              <InsightGrid
                className={
                  width === '360px'
                    ? 'sm:grid-cols-2 lg:grid-cols-2 sm:[&>[data-size=standard]]:col-span-2'
                    : undefined
                }
              >
                {states.map((state) => (
                  <InsightTile
                    key={state.kind}
                    title={state.kind}
                    state={state}
                    size="compact"
                    description="A sample insight"
                  >
                    <InsightValue
                      value={metric.value ?? '0'}
                      context="active users"
                      change={metric.change}
                    />
                  </InsightTile>
                ))}
                <InsightTile
                  title="Unavailable metric"
                  state={unavailable.state}
                />
                <InsightTile title="Progress" state={{ kind: 'ready' }}>
                  <InsightProgress
                    completed={52}
                    total={187}
                    segments={insightSegments}
                  />
                </InsightTile>
                <InsightTile
                  title="Breakdown"
                  size="wide"
                  state={{ kind: 'ready' }}
                >
                  <InsightBreakdown segments={insightSegments} />
                </InsightTile>
                <InsightTile title="Attention" state={{ kind: 'ready' }}>
                  <InsightList
                    rows={[
                      {
                        key: '1',
                        href: '#',
                        title: 'Review blocked work',
                        meta: 'Today',
                        tone: 'warning',
                      },
                    ]}
                    seeAllHref="#"
                  />
                </InsightTile>
                <InsightTile title="No activity" state={{ kind: 'ready' }}>
                  <InsightZeroSummary>No runs yet</InsightZeroSummary>
                </InsightTile>
                <InsightTile title="Empty progress" state={{ kind: 'ready' }}>
                  <InsightProgress completed={0} total={0} />
                </InsightTile>
              </InsightGrid>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
