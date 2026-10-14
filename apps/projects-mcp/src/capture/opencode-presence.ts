import { z } from 'zod'

const statusEvent = z.object({
  type: z.literal('session.status'),
  properties: z.object({
    sessionID: z.string(),
    status: z.object({ type: z.enum(['busy', 'retry', 'idle']) }),
  }),
})
const idleEvent = z.object({
  type: z.literal('session.idle'),
  properties: z.object({ sessionID: z.string() }),
})

/** Native plugin events only. Prompt/message/tool payloads cannot renew presence. */
export function createOpencodePresenceObserver(options: {
  sessionId: string
  start: (active: () => boolean) => () => void
}) {
  let active = false
  let stop: (() => void) | undefined
  let ended = false
  return {
    observe(value: unknown) {
      if (ended) return
      const status = statusEvent.safeParse(value)
      if (
        status.success &&
        status.data.properties.sessionID === options.sessionId
      ) {
        active = status.data.properties.status.type !== 'idle'
        if (active && !stop) stop = options.start(() => active && !ended)
        return
      }
      const idle = idleEvent.safeParse(value)
      if (idle.success && idle.data.properties.sessionID === options.sessionId)
        active = false
    },
    stop() {
      ended = true
      active = false
      stop?.()
      stop = undefined
    },
  }
}
