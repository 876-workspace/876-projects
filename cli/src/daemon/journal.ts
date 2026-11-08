import { open, readFile, stat } from 'node:fs/promises'

import {
  applyEvent,
  readState,
  writeState,
  type DaemonState,
  type JournalEvent,
} from './state.js'

export const JOURNAL_COMPACT_BYTES = 5 * 1024 * 1024

/**
 * Append-only event log. Appends are serialized and fsynced per batch;
 * compaction folds the journal into `state.json` and empties it.
 */
export class Journal {
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly files: { journal: string; state: string },
    private readonly compactBytes = JOURNAL_COMPACT_BYTES
  ) {}

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work)
    this.queue = next.catch(() => undefined)
    return next
  }

  append(events: JournalEvent[]): Promise<void> {
    if (events.length === 0) return Promise.resolve()
    return this.serial(async () => {
      const handle = await open(this.files.journal, 'a', 0o600)
      try {
        await handle.appendFile(
          events.map((event) => JSON.stringify(event)).join('\n') + '\n'
        )
        await handle.sync()
      } finally {
        await handle.close()
      }
    })
  }

  /** `state.json` plus every journal event written since it. */
  async load(): Promise<DaemonState> {
    const state = await readState(this.files.state)
    let text = ''
    try {
      text = await readFile(this.files.journal, 'utf8')
    } catch {
      /* No journal yet. */
    }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      try {
        applyEvent(state, JSON.parse(line) as JournalEvent)
      } catch {
        /* A torn last line from a crash is dropped. */
      }
    }
    return state
  }

  /** Folds the journal into `state.json` when it has grown past the limit. */
  compactIfNeeded(state: DaemonState): Promise<boolean> {
    return this.serial(async () => {
      const size = await stat(this.files.journal).then(
        (info) => info.size,
        () => 0
      )
      if (size <= this.compactBytes) return false
      await writeState(this.files.state, state)
      const handle = await open(this.files.journal, 'w', 0o600)
      await handle.close()
      return true
    })
  }
}
