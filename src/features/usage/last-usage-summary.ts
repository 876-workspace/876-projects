import { z } from 'zod'
import type {
  StoredUsageSummary,
  UsageSummaryResponse,
  UsageViewer,
} from '@/types/usage'

const PREFIX = '876:usage-summary:'
const KEEP_SECONDS = 24 * 3600

const toneSchema = z.enum(['neutral', 'warning', 'negative'])
const gatewaySchema = z.object({
  title: z.literal('Vercel AI Gateway'),
  accountName: z.string(),
  label: z.enum(['Token Pass', 'AI Gateway credits']),
  state: z.enum([
    'available',
    'exhausted',
    'needs-verification',
    'unreadable',
    'stale',
  ]),
  rows: z.array(
    z.object({
      kind: z.enum(['window', 'monthly', 'balance', 'total']),
      title: z.string(),
      usedPercent: z.number().nullable(),
      remaining: z.number().nullable(),
      used: z.number().nullable(),
      limit: z.number().nullable(),
      resetsAt: z.number().nullable(),
      observedAt: z.number(),
      status: z.enum(['fresh', 'stale', 'unreadable', 'needs-verification']),
      exhausted: z.boolean(),
      unknown: z.boolean(),
    })
  ),
  syncedAt: z.number().nullable(),
})
const summarySchema: z.ZodType<UsageSummaryResponse> = z.object({
  ring: z.object({
    percent: z.number().nullable(),
    tone: toneSchema,
    providerKey: z.string().nullable(),
    accountRef: z.string().nullable(),
    label: z.string(),
    readAt: z.number().nullable(),
    old: z.boolean(),
  }),
  headline: z.string(),
  providers: z.array(
    z.object({
      providerKey: z.string(),
      worstPercent: z.number().nullable(),
      tone: toneSchema,
    })
  ),
  accounts: z.array(
    z.object({
      accountRef: z.string(),
      name: z.string(),
      providerKey: z.string(),
      harnessKey: z.string().nullable(),
      productName: z.string(),
      planName: z.string().nullable(),
      worstPercent: z.number().nullable(),
      limits: z.array(
        z.object({
          key: z.string(),
          title: z.string(),
          scopeModel: z.string().nullable(),
          usedPercent: z.number().nullable(),
          tone: toneSchema,
          resetsAt: z.number().nullable(),
          runsOutAt: z.number().nullable(),
          readAt: z.number(),
          status: z.enum(['fresh', 'stale', 'unreadable']),
        })
      ),
      unavailable: z.object({ reason: z.string() }).nullable(),
      unlimited: z.boolean(),
      gateway: gatewaySchema.nullish(),
    })
  ),
  newestReadingAt: z.number().nullable(),
  allUsage: z.boolean().optional(),
})
const storedSchema = z.object({ savedAt: z.number(), summary: summarySchema })

const keyOf = ({ orgId, userId }: UsageViewer) => `${PREFIX}${orgId}:${userId}`

function parseStored(raw: string, now: number): StoredUsageSummary | null {
  try {
    const { data } = storedSchema.safeParse(JSON.parse(raw))
    return data && now - data.savedAt <= KEEP_SECONDS ? data : null
  } catch {
    return null
  }
}

/**
 * The viewer's last usage summary from this device, or null. An entry that is
 * over a day old or no longer has the expected shape is removed.
 */
export function readLastUsageSummary(
  viewer: UsageViewer,
  now: number
): StoredUsageSummary | null {
  try {
    const raw = localStorage.getItem(keyOf(viewer))
    if (raw === null) return null
    const stored = parseStored(raw, now)
    if (!stored) localStorage.removeItem(keyOf(viewer))
    return stored
  } catch {
    // Storage is blocked: there is nothing to show.
    return null
  }
}

/** Keeps the summary on this device for the viewer's next visit. */
export function writeLastUsageSummary(
  viewer: UsageViewer,
  summary: UsageSummaryResponse,
  now: number
): void {
  try {
    localStorage.setItem(
      keyOf(viewer),
      JSON.stringify({ savedAt: now, summary } satisfies StoredUsageSummary)
    )
  } catch {
    // Storage is blocked or full: the next visit starts from the server.
  }
}

/** Removes every stored summary, for sign-out and refused access. */
export function clearLastUsageSummaries(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index)
    )
    for (const key of keys)
      if (key?.startsWith(PREFIX)) localStorage.removeItem(key)
  } catch {
    // Storage is blocked, so nothing was stored.
  }
}
