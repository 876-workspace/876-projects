import { createHash } from 'node:crypto'
import type { SyncRunTasksInput } from '@876/projects'

/** Serialize and coalesce native snapshots without blocking harness callbacks. */
export function createNativeTaskMirror(options: {
  harnessKey: string
  sessionId: string
  listId?: string
  send: (snapshot: SyncRunTasksInput) => Promise<boolean>
  warn: () => void
}) {
  let pending: { tasks: SyncRunTasksInput['tasks']; revision?: number } | null =
    null
  let timer: ReturnType<typeof setTimeout> | undefined
  let sending = false
  let stopped = false
  let sentHash: string | null = null
  function schedule() {
    if (!timer && !sending && !stopped) {
      timer = setTimeout(() => void flush(), 250)
      timer.unref()
    }
  }
  async function flush() {
    timer = undefined
    const snapshot = pending
    pending = null
    if (!snapshot || stopped) return
    const { tasks, revision } = snapshot
    const hash = createHash('sha256')
      .update(JSON.stringify(snapshot))
      .digest('hex')
    if (hash === sentHash) return
    sending = true
    try {
      if (
        await options.send({
          source: {
            harnessKey: options.harnessKey,
            sessionId: options.sessionId,
            listId: options.listId ?? 'native-todos',
          },
          authoritative: true,
          revision,
          tasks,
        })
      )
        sentHash = hash
      else options.warn()
    } catch {
      options.warn()
    } finally {
      sending = false
      if (pending) schedule()
    }
  }
  return {
    observe(tasks: SyncRunTasksInput['tasks'], revision?: number) {
      if (!stopped) {
        pending = { tasks, revision }
        schedule()
      }
    },
    stop() {
      stopped = true
      pending = null
      clearTimeout(timer)
    },
  }
}
