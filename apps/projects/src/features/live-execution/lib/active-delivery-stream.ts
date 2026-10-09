import {
  activeDeliveryScopeStreamDegradedSchema,
  activeDeliveryScopeStreamRemoveSchema,
  activeDeliveryScopeStreamSnapshotSchema,
  activeDeliveryScopeStreamUpsertSchema,
  type ActiveDeliveryScope,
} from '@/types/active-delivery-stream'
import {
  diffActiveDeliveryScopes,
  indexActiveDeliveryScopes,
} from './active-delivery-diff'

const encoder = new TextEncoder()

export type ActiveDeliveryScopeStreamOptions = {
  initialScopes: ActiveDeliveryScope[]
  readScopes: (signal: AbortSignal) => Promise<ActiveDeliveryScope[]>
  signal: AbortSignal
  now?: () => number
  sampleMs?: number
  keepaliveMs?: number
  maxAgeMs?: number
  maxFailures?: number
}

function encodeSse(input: {
  event?: string
  id?: number
  retry?: number
  data?: unknown
}) {
  const lines: string[] = []
  if (input.id !== undefined) lines.push(`id: ${input.id}`)
  if (input.event) lines.push(`event: ${input.event}`)
  if (input.retry !== undefined) lines.push(`retry: ${input.retry}`)
  if (input.data !== undefined)
    lines.push(`data: ${JSON.stringify(input.data)}`)
  lines.push('', '')
  return encoder.encode(lines.join('\n'))
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal.addEventListener('abort', finish, { once: true })
  })
}

function serverTime(now: () => number) {
  return Math.floor(now() / 1000)
}

export function createActiveDeliveryScopeStream(
  options: ActiveDeliveryScopeStreamOptions
): ReadableStream<Uint8Array> {
  const now = options.now ?? Date.now
  const sampleMs = options.sampleMs ?? 1_000
  const keepaliveMs = options.keepaliveMs ?? 15_000
  const maxAgeMs = options.maxAgeMs ?? 240_000
  const maxFailures = options.maxFailures ?? 3
  const abort = new AbortController()
  const cancelStream = () => abort.abort()
  options.signal.addEventListener('abort', cancelStream, { once: true })
  if (options.signal.aborted) abort.abort()

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const openedAt = now()
      let sequence = 0
      let previous = indexActiveDeliveryScopes(options.initialScopes)
      let lastKeepaliveAt = openedAt
      let failures = 0

      try {
        controller.enqueue(encodeSse({ retry: 1_000 }))
        controller.enqueue(
          encodeSse({
            event: 'snapshot',
            id: ++sequence,
            data: activeDeliveryScopeStreamSnapshotSchema.parse({
              type: 'snapshot',
              serverTime: serverTime(now),
              data: options.initialScopes,
            }),
          })
        )

        while (!abort.signal.aborted && now() - openedAt < maxAgeMs) {
          await abortableDelay(sampleMs, abort.signal)
          if (abort.signal.aborted || now() - openedAt >= maxAgeMs) break

          try {
            const scopes = await options.readScopes(abort.signal)
            failures = 0
            const result = diffActiveDeliveryScopes(previous, scopes)
            previous = result.next

            for (const delta of result.deltas)
              controller.enqueue(
                encodeSse({
                  event: delta.type,
                  id: ++sequence,
                  data:
                    delta.type === 'upsert'
                      ? activeDeliveryScopeStreamUpsertSchema.parse({
                          ...delta,
                          serverTime: serverTime(now),
                        })
                      : activeDeliveryScopeStreamRemoveSchema.parse({
                          ...delta,
                          serverTime: serverTime(now),
                        }),
                })
              )
          } catch {
            failures++
            if (failures >= maxFailures) {
              controller.enqueue(
                encodeSse({
                  event: 'degraded',
                  data: activeDeliveryScopeStreamDegradedSchema.parse({
                    type: 'degraded',
                    serverTime: serverTime(now),
                  }),
                })
              )
              break
            }
          }

          if (now() - lastKeepaliveAt >= keepaliveMs) {
            controller.enqueue(encoder.encode(`: keepalive ${now()}\n\n`))
            lastKeepaliveAt = now()
          }
        }
      } finally {
        options.signal.removeEventListener('abort', cancelStream)
        try {
          controller.close()
        } catch {
          // The browser may cancel its reader as the request is aborted.
        }
      }
    },
    cancel: cancelStream,
  })
}
