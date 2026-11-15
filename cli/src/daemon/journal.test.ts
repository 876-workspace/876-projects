import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { Journal } from './journal.js'
import { applyEvent, emptyState, type Entry } from './state.js'

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), '876-journal-'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const entry = (id: string): Entry => ({
  id,
  managed: false,
  phase: 'running',
  pid: 1,
  startTime: '1',
  executionId: 'agex_1',
  parentExecutionId: null,
  briefId: null,
  nativeRef: null,
  cwd: '/tmp',
  registeredAt: 1,
  spawnedAt: null,
  baseline: null,
  launch: null,
  deadlineAt: null,
  startupUnconfirmed: false,
  sharedTree: false,
  exit: null,
  recoveryReportId: null,
  reportReadyAt: null,
  runtimeStatus: null,
  endReason: null,
  reportId: null,
  seq: null,
  finalizedAt: null,
})

describe('Journal', () => {
  const files = () => ({
    journal: join(dir, 'journal.jsonl'),
    state: join(dir, 'state.json'),
  })

  it('replays appended events into the state', async () => {
    const journal = new Journal(files())
    await journal.append([
      { ts: 1, type: 'watch.registered', id: 'a', entry: entry('a') },
      {
        ts: 2,
        type: 'process.finalized',
        id: 'a',
        patch: { phase: 'finalized', seq: 3 },
      },
    ])
    const state = await journal.load()
    expect(state.entries.a).toMatchObject({ phase: 'finalized', seq: 3 })
    expect(state.eventSeq).toBe(3)
  })

  it('drops a torn last line', async () => {
    const journal = new Journal(files())
    await journal.append([
      { ts: 1, type: 'watch.registered', id: 'a', entry: entry('a') },
    ])
    await writeFile(files().journal, '{"ts":2,"type":"proc', { flag: 'a' })
    expect(Object.keys((await journal.load()).entries)).toEqual(['a'])
  })

  it('compacts into state.json and keeps loading the same state', async () => {
    const journal = new Journal(files(), 10)
    const state = emptyState()
    const events = [
      { ts: 1, type: 'watch.registered' as const, id: 'a', entry: entry('a') },
      {
        ts: 2,
        type: 'process.exited' as const,
        id: 'a',
        patch: { phase: 'exited' as const },
      },
    ]
    for (const event of events) applyEvent(state, event)
    await journal.append(events)
    expect(await journal.compactIfNeeded(state)).toBe(true)
    expect(await readFile(files().journal, 'utf8')).toBe('')
    expect((await journal.load()).entries.a?.phase).toBe('exited')
  })
})
