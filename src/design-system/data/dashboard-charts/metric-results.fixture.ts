import type {
  MetricGroup,
  MetricResult,
  MetricResultOk,
  MetricResultUnavailable,
} from '@876/projects/metrics'

/*
 * Fixture MetricResults for the Console dashboard tile specimens. They follow
 * the envelope exactly (integer strings, Unix seconds). The money specimens are
 * not on the owner layout; they prove the chart styles render JMD and USD.
 */

const DAY = 86_400
const TIMEZONE = 'America/Jamaica'
// 1 Nov 2026 00:00 in Jamaica (UTC-5, no daylight saving).
const NOV_1 = Date.UTC(2026, 10, 1, 5) / 1000
const DAYS = 7
const FROM = NOV_1
const TO = NOV_1 + DAYS * DAY
const NOW = NOV_1 + 5 * DAY + 14 * 3600

const window = {
  kind: 'period' as const,
  period: 'last-7-days' as const,
  from: FROM,
  to: TO,
  timezone: TIMEZONE,
}
const comparisonWindow = {
  kind: 'period' as const,
  period: 'last-7-days' as const,
  from: FROM - DAYS * DAY,
  to: FROM,
  timezone: TIMEZONE,
}
const asOf = { kind: 'as-of' as const, asOf: NOW, timezone: TIMEZONE }

export const fixtureComparisonLabel = 'vs Oct 25 to 31'

function breakdown(...rows: Array<[string, string, string]>) {
  return rows.map(([key, label, value]) => ({ key, label, value }))
}

function flowGroup(
  currency: string | null,
  current: number[],
  previous: number[],
  rows: MetricGroup['breakdown'] = null,
  scale = 1
): MetricGroup {
  const sum = (values: number[]) =>
    values.reduce((total, value) => total + value * scale, 0)

  return {
    currency,
    value: String(sum(current)),
    previous: String(sum(previous)),
    series: current.map((value, day) => ({
      start: FROM + day * DAY,
      end: FROM + (day + 1) * DAY,
      value: String(value * scale),
      previous: String(previous[day]! * scale),
    })),
    breakdown: rows,
  }
}

function snapshotGroup(value: string): MetricGroup {
  return {
    currency: null,
    value,
    previous: null,
    series: null,
    breakdown: null,
  }
}

function ok(
  key: string,
  unit: MetricResultOk['unit'],
  temporal: MetricResultOk['temporal'],
  groups: MetricGroup[]
): MetricResultOk {
  const flow = temporal === 'flow'

  return {
    object: 'metric-result',
    status: 'ok',
    key,
    unit,
    temporal,
    window: flow ? window : asOf,
    comparisonWindow: flow ? comparisonWindow : null,
    granularity: flow ? 'day' : null,
    groups,
    computedAt: NOW,
    dataAsOf: NOW,
  }
}

export const usersTotal = ok('users-total', 'count', 'snapshot', [
  snapshotGroup('14820'),
])
export const organizationsTotal = ok(
  'organizations-total',
  'count',
  'snapshot',
  [snapshotGroup('3604')]
)
export const validSessions = ok('valid-sessions', 'count', 'snapshot', [
  snapshotGroup('912'),
])

export const dailyActiveUsers = ok('active-users', 'count', 'flow', [
  { ...snapshotGroup('412'), previous: '388' },
])
export const monthlyActiveUsers = ok('active-users', 'count', 'flow', [
  { ...snapshotGroup('3184'), previous: '2971' },
])

export const activeUsersByApp = ok('active-users', 'count', 'flow', [
  {
    ...flowGroup(null, [0], [0]),
    value: '412',
    previous: '388',
    series: null,
    breakdown: breakdown(
      ['invoice', 'Invoice', '241'],
      ['console', 'Console', '96'],
      ['time', 'Time', '88'],
      ['crm', 'CRM', '54'],
      ['work', 'Work', '31']
    ),
  },
])

export const signIns = ok('sign-ins', 'count', 'flow', [
  flowGroup(null, [88, 102, 97, 111, 94, 59, 65], [81, 90, 99, 92, 88, 56, 63]),
])

export const signInsByMethod = ok('sign-ins', 'count', 'flow', [
  {
    ...flowGroup(null, [0], [0]),
    value: '616',
    previous: '569',
    series: null,
    breakdown: breakdown(
      ['google', 'Google', '301'],
      ['email-code', 'Email code', '122'],
      ['password', 'Password', '97'],
      ['microsoft', 'Microsoft', '58'],
      ['id-token', '876 account', '38']
    ),
  },
])

export const signups = ok('signups', 'count', 'flow', [
  flowGroup(
    null,
    [38, 52, 47, 61, 44, 29, 35],
    [31, 40, 49, 42, 38, 26, 33],
    breakdown(
      ['jm', 'Jamaica', '178'],
      ['us', 'United States', '52'],
      ['gb', 'United Kingdom', '31'],
      ['ca', 'Canada', '20'],
      ['tt', 'Trinidad and Tobago', '14'],
      ['bb', 'Barbados', '11']
    )
  ),
])

export const onboardingCompleted = ok('onboarding-completed', 'count', 'flow', [
  flowGroup(null, [9, 12, 8, 14, 11, 5, 7], [7, 9, 10, 8, 9, 4, 6]),
])
export const onboardingIncomplete = ok(
  'onboarding-incomplete',
  'count',
  'snapshot',
  [snapshotGroup('37')]
)

export const organizationsCreated = ok(
  'organizations-created',
  'count',
  'flow',
  [flowGroup(null, [4, 7, 5, 9, 6, 2, 3], [5, 6, 6, 7, 5, 3, 3])]
)

export const appEnrollments = ok('app-enrollments', 'count', 'flow', [
  {
    ...flowGroup(null, [0], [0]),
    value: '321',
    previous: '288',
    series: null,
    breakdown: breakdown(
      ['invoice', 'Invoice', '148'],
      ['time', 'Time', '71'],
      ['crm', 'CRM', '58'],
      ['work', 'Work', '27'],
      ['communications', 'Communications', '12'],
      ['account', 'Account', '5']
    ),
  },
])

export const signInFailures = ok('sign-in-failures', 'count', 'flow', [
  flowGroup(
    null,
    [12, 9, 31, 14, 8, 6, 11],
    [10, 11, 12, 9, 13, 7, 8],
    breakdown(
      ['us', 'United States', '48'],
      ['jm', 'Jamaica', '27'],
      ['ng', 'Nigeria', '16']
    )
  ),
])
export const signInFailuresLast24Hours = ok(
  'sign-in-failures',
  'count',
  'flow',
  [{ ...snapshotGroup('17'), previous: '12' }]
)

export const platformRevenue = ok('platform-revenue', 'money', 'flow', [
  flowGroup(
    'JMD',
    [41, 52, 47, 61, 44, 29, 35],
    [31, 40, 49, 42, 38, 26, 33],
    null,
    650_000
  ),
  flowGroup(
    'USD',
    [22, 31, 27, 38, 25, 14, 19],
    [18, 25, 29, 24, 22, 12, 17],
    null,
    41_000
  ),
])

function agingGroup(
  currency: string,
  rows: Array<[string, string, string]>
): MetricGroup {
  return {
    currency,
    value: rows.reduce((sum, row) => sum + BigInt(row[2]), 0n).toString(),
    previous: null,
    series: null,
    breakdown: breakdown(...rows),
  }
}

/** Not on the owner layout; a specimen of the segmented bar in JMD and USD. */
export const receivablesAging = ok('receivables-total', 'money', 'snapshot', [
  agingGroup('JMD', [
    ['current', 'Current', '312450000'],
    ['1-15', '1–15 days', '96800000'],
    ['16-30', '16–30 days', '41250000'],
    ['31-45', '31–45 days', '18900000'],
    ['45-plus', '> 45 days', '27400000'],
  ]),
  agingGroup('USD', [
    ['current', 'Current', '1284050'],
    ['1-15', '1–15 days', '320000'],
    ['16-30', '16–30 days', '0'],
    ['31-45', '31–45 days', '75000'],
    ['45-plus', '> 45 days', '0'],
  ]),
])

/** A currency with a breakdown, for the donut in money. */
export const platformRevenueByApp = ok('platform-revenue', 'money', 'flow', [
  {
    ...flowGroup('JMD', [0], [0]),
    value: '412800000',
    previous: null,
    series: null,
    breakdown: breakdown(
      ['invoice', 'Invoice', '168000000'],
      ['time', 'Time', '84500000'],
      ['crm', 'CRM', '72300000'],
      ['work', 'Work', '31200000'],
      ['communications', 'Communications', '56800000']
    ),
  },
])

/** A count flow with no rows: the chart shows its empty state. */
export const emptySeries = ok('signups', 'count', 'flow', [
  { currency: null, value: '0', previous: '0', series: [], breakdown: [] },
])

export const unavailable: MetricResultUnavailable = {
  object: 'metric-result',
  status: 'unavailable',
  key: 'signups',
  error: { code: 'metrics/unavailable', message: 'Platform did not answer.' },
}

export const fixtureResults: Record<string, MetricResult> = {
  usersTotal,
  organizationsTotal,
  validSessions,
  dailyActiveUsers,
  monthlyActiveUsers,
  activeUsersByApp,
  signIns,
  signInsByMethod,
  signups,
  onboardingCompleted,
  onboardingIncomplete,
  organizationsCreated,
  appEnrollments,
  signInFailures,
  signInFailuresLast24Hours,
  platformRevenue,
  receivablesAging,
  platformRevenueByApp,
  emptySeries,
  unavailable,
}
