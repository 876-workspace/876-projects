import type { ProjectProgressHistory } from '@876/projects/project-progress'

const DAY = 86_400
const SAMPLE_WEEKS = 4
const SAMPLE_DAYS = SAMPLE_WEEKS * 7
const STALE_DAYS = 14
const MINIMUM_COMPLETED = 4
const MAX_FORECAST_DAYS = 365

export type CompletionForecast = {
  earliest: number
  latest: number
  completesInSample: number
  remaining: number
  recentScopeIncrease: number
  days: number
  sampleFrom: number
  sampleUntil: number
}

export function estimateProjectCompletion(
  history: ProjectProgressHistory,
  status: string,
  now: number
): CompletionForecast | null {
  if (
    status !== 'active' ||
    !Number.isFinite(history.generatedAt) ||
    history.generatedAt > now + 300 ||
    now - history.generatedAt >= 2 * DAY
  )
    return null

  // Ignore today's partial bucket in the rate, but use its real remaining scope.
  const points = history.points.slice(-(SAMPLE_DAYS + 2))
  const first = points[0]
  const current = points.at(-1)
  const sampleEnd = points.at(-2)
  if (
    !first ||
    !current ||
    !sampleEnd ||
    points.length !== SAMPLE_DAYS + 2 ||
    first.scope < 1 ||
    current.date !== Math.floor(history.generatedAt / DAY) * DAY ||
    points.some(
      (point, index) =>
        point.date !== first.date + index * DAY || point.scope < point.completed
    )
  )
    return null

  const remaining = current.scope - current.completed
  if (remaining < 1) return null

  const velocities: number[] = []
  let previous = first.completed
  for (let week = 1; week <= SAMPLE_WEEKS; week += 1) {
    const completed = points[week * 7]!.completed
    if (completed < previous) return null
    velocities.push(completed - previous)
    previous = completed
  }
  const completesInSample = sampleEnd.completed - first.completed
  if (
    completesInSample < MINIMUM_COMPLETED ||
    velocities.filter((value) => value > 0).length < 2 ||
    current.completed === points.at(-(STALE_DAYS + 1))!.completed
  )
    return null

  const recentScopeIncrease = Math.max(0, sampleEnd.scope - first.scope)
  const growthPerWeek = recentScopeIncrease / SAMPLE_WEEKS
  const sorted = [...velocities].sort((a, b) => a - b)
  const average = completesInSample / SAMPLE_WEEKS
  // Avoid interpreting canceled or removed work as delivery. Recent net additions
  // are a headwind in the conservative scenario; the faster scenario holds scope fixed.
  const conservative =
    Math.min(average, (sorted[0]! + sorted[1]!) / 2) - growthPerWeek
  const faster = Math.max(average, (sorted[2]! + sorted[3]!) / 2)
  if (conservative <= 0 || faster <= 0) return null

  const earlyDays = Math.max(1, Math.ceil((7 * remaining) / faster))
  const lateDays = Math.max(
    earlyDays + 1,
    Math.ceil((7 * remaining) / conservative)
  )
  if (lateDays > MAX_FORECAST_DAYS) return null

  return {
    earliest: current.date + earlyDays * DAY,
    latest: current.date + lateDays * DAY,
    completesInSample,
    remaining,
    recentScopeIncrease,
    days: SAMPLE_DAYS,
    sampleFrom: first.date + DAY,
    sampleUntil: sampleEnd.date,
  }
}
