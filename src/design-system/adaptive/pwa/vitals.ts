import { z } from 'zod'

/** Core Web Vitals Console reports; Next also reports FCP and its own marks. */
export const VITAL_NAMES = ['LCP', 'INP', 'CLS', 'TTFB'] as const

/** Batches larger than this are dropped, not stored. */
export const MAX_VITALS_PER_BATCH = 20
export const MAX_TIMINGS_PER_BATCH = 20

/**
 * What a person saw, and when: the frame on launch, then for an in-app move the
 * response to the tap, the skeleton and the page's data. `shell-visible` is the
 * stored shell of an installed app.
 */
export const TIMING_NAMES = [
  'frame-visible',
  'navigation-feedback',
  'navigation-skeleton',
  'navigation-ready',
  'shell-visible',
] as const

/** A longer wait is a stopped or backgrounded page, not a measurement. */
export const MAX_TIMING_MS = 120_000

export const vitalSchema = z.strictObject({
  name: z.enum(VITAL_NAMES),
  value: z.number().finite().nonnegative(),
  rating: z.enum(['good', 'needs-improvement', 'poor']),
})

export const timingSchema = z.strictObject({
  name: z.enum(TIMING_NAMES),
  value: z.number().finite().nonnegative().max(MAX_TIMING_MS),
  launch: z.enum(['browser', 'installed']),
  worker: z.enum(['cold', 'warm', 'unknown']),
})

/**
 * One page view's metrics. No user, organization, path values, query string
 * or user agent: the route is the pattern (`/users/[username]`).
 */
export const vitalsBatchSchema = z
  .strictObject({
    route: z
      .string()
      .max(200)
      .regex(/^\/[\w\-[\]./()@]*$/),
    sizeClass: z.enum(['compact', 'medium', 'expanded']),
    perfTier: z.enum(['full', 'lite']),
    connection: z.enum(['slow-2g', '2g', '3g', '4g', 'unknown']),
    buildId: z.string().max(64),
    metrics: z.array(vitalSchema),
    timings: z.array(timingSchema).default([]),
  })
  .refine((batch) => batch.metrics.length + batch.timings.length > 0, {
    error: 'A batch holds at least one measurement.',
  })

export type Vital = z.infer<typeof vitalSchema>
export type TimingName = (typeof TIMING_NAMES)[number]
export type Timing = z.infer<typeof timingSchema>
export type VitalsBatch = z.infer<typeof vitalsBatchSchema>

/** Share of page views that report on the full tier; lite always reports. */
export const FULL_TIER_SAMPLE_RATE = 0.25

/**
 * Turns a path into its route pattern by putting each dynamic param's name
 * back where its value stands: `/users/ada` with `{ username: 'ada' }` is
 * `/users/[username]`, and a catch-all becomes `[...name]`.
 */
export function routePattern(
  pathname: string,
  params: Record<string, string | string[] | undefined>
): string {
  const segments = pathname.split('/').filter(Boolean).map(decodeSafe)
  const names = new Map<string, string>()
  for (const [name, value] of Object.entries(params)) {
    if (typeof value === 'string') names.set(value, `[${name}]`)
  }
  const out: string[] = []
  for (let i = 0; i < segments.length; i++) {
    const catchAll = Object.entries(params).find(
      ([, value]) =>
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((part, j) => segments[i + j] === part)
    )
    if (catchAll) {
      out.push(`[...${catchAll[0]}]`)
      i += (catchAll[1] as string[]).length - 1
      continue
    }
    out.push(names.get(segments[i]) ?? segments[i])
  }
  return `/${out.join('/')}`
}

/** Routes a page asked to report under another pattern. */
const scrubbed = new Map<string, string>()

/** Reports `route` as `pattern`, so its address never leaves the browser. */
export function scrubVitalsRoute(route: string, pattern: string): void {
  scrubbed.set(route, pattern)
}

export function reportedRoute(route: string): string {
  return scrubbed.get(route) ?? route
}

function decodeSafe(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}
