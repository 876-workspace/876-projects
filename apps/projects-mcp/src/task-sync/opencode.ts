import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { SyncRunTasksInput } from '@876/projects'

const eventSchema = z.object({
  type: z.literal('todo.updated'),
  properties: z.object({
    sessionID: z.string().min(1),
    todos: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          content: z.string().trim().min(1).max(300),
          status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']),
        })
      )
      .max(100),
  }),
})

/** Only the native todo metadata event is accepted; message/tool events are ignored. */
export function opencodeTaskSnapshot(
  value: unknown,
  externalSessionId: string
) {
  const parsed = eventSchema.safeParse(value)
  if (!parsed.success || parsed.data.properties.sessionID !== externalSessionId)
    return null
  const rows = parsed.data.properties.todos
  if (
    new Set(rows.map((row) => row.id)).size !== rows.length ||
    rows.filter((row) => row.status === 'in_progress').length > 2
  )
    return null
  return rows.map((row, position) => ({
    externalTaskId: row.id,
    title: row.content,
    status:
      row.status === 'in_progress'
        ? ('in-progress' as const)
        : row.status === 'cancelled'
          ? ('canceled' as const)
          : row.status,
    position,
  }))
}

/** Coalesce bursts, serialize requests and remember only successfully sent metadata. */
export function createOpencodeTaskAdapter(options: {
  externalSessionId: string
  sessionId: string
  send: (snapshot: SyncRunTasksInput) => Promise<boolean>
  warn: () => void
}) {
  let pending: ReturnType<typeof opencodeTaskSnapshot> = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let sending = false
  let stopped = false
  let sentHash: string | null = null

  const schedule = () => {
    if (!timer && !sending && !stopped) {
      timer = setTimeout(() => void flush(), 250)
      timer.unref()
    }
  }
  async function flush() {
    timer = undefined
    const tasks = pending
    pending = null
    if (!tasks || stopped) return
    const hash = createHash('sha256')
      .update(JSON.stringify(tasks))
      .digest('hex')
    if (hash === sentHash) return
    sending = true
    try {
      const success = await options.send({
        source: {
          harnessKey: 'opencode',
          sessionId: options.sessionId,
          listId: 'native-todos',
        },
        authoritative: true,
        tasks,
      })
      if (success) sentHash = hash
      else options.warn()
    } catch {
      options.warn()
    } finally {
      sending = false
      if (pending) schedule()
    }
  }
  return {
    observe(value: unknown) {
      if (stopped) return
      const tasks = opencodeTaskSnapshot(value, options.externalSessionId)
      if (!tasks) return
      pending = tasks
      schedule()
    },
    stop() {
      stopped = true
      pending = null
      clearTimeout(timer)
    },
  }
}
