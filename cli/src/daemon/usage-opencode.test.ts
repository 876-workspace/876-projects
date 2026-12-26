import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { sessionUsageReader } from './usage-sources.js'

type Row = {
  table: 'message' | 'session_message'
  id: string
  data: Record<string, unknown> & {
    tokens: { total?: number; input: number; output: number; reasoning: number }
  }
}

const fixture = readFileSync(
  join(
    import.meta.dirname,
    '__fixtures__/usage-sessions/opencode/messages.jsonl'
  ),
  'utf8'
)
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as Row)

let folder: string
let db: DatabaseSync
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'opencode-'))
  await mkdir(folder, { recursive: true })
  db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(
    join(folder, 'opencode.db')
  )
  db.exec(`
    CREATE TABLE session (id text PRIMARY KEY, parent_id text);
    CREATE TABLE message (id text PRIMARY KEY, session_id text, data text);
    CREATE TABLE session_message (id text PRIMARY KEY, session_id text, type text, data text);
    INSERT INTO session VALUES ('ses_1', NULL), ('ses_child', 'ses_1'), ('ses_own', 'ses_1')`)
})
afterEach(async () => {
  db.close()
  await rm(folder, { recursive: true, force: true })
})

function add(table: Row['table'], id: string, session: string, data: object) {
  if (table === 'message')
    db.prepare('INSERT INTO message VALUES (?, ?, ?)').run(
      id,
      session,
      JSON.stringify({ role: 'assistant', ...data })
    )
  else
    db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?)').run(
      id,
      session,
      'assistant',
      JSON.stringify(data)
    )
}

const read = (nativeSessionId = 'ses_1') =>
  sessionUsageReader('opencode')!.read({
    homeDir: folder,
    configDir: folder,
    nativeSessionId,
    hasOwnExecution: (id) => id === 'ses_own',
    state: { session: null },
    final: true,
    onSkipped: () => {},
  })

const answer = (input: number, overrides: object = {}) => ({
  tokens: { input, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
  cost: 0,
  time: { created: 1_797_000_000_000, completed: 1_797_000_001_000 },
  ...overrides,
})

describe('OpenCode session usage', () => {
  it('reads both tables of the fixture, with cache and reasoning in the counts', async () => {
    for (const { table, id, data } of fixture) add(table, id, 'ses_1', data)
    const result = await read()
    if (result.state !== 'read') throw new Error(result.state)
    expect(result.records).toHaveLength(8)
    for (const { table, id, data } of fixture) {
      const record = result.records.find(
        (row) => row.requestKey === `opencode:${id}`
      )
      expect(record).toMatchObject({
        rawModel: 'opencode/deepseek-v4.1-flash-free',
        outputTokens: data.tokens.output + data.tokens.reasoning,
      })
      // A cost of 0 with tokens is unknown, not free.
      expect(record).not.toHaveProperty('harnessEstimate')
      if (table === 'message')
        expect(record!.inputTokens! + record!.outputTokens!).toBe(
          data.tokens.total
        )
    }
  })

  it('counts a message in both tables once, and only finished answers', async () => {
    add('message', 'm1', 'ses_1', answer(10, { cost: 0.25 }))
    add('session_message', 'm1', 'ses_1', answer(99))
    add('session_message', 'm2', 'ses_1', answer(20))
    add('message', 'running', 'ses_1', answer(30, { time: { created: 1 } }))
    add('message', 'user', 'ses_1', answer(40, { role: 'user' }))
    add('message', 'child', 'ses_child', answer(50))
    add('message', 'own', 'ses_own', answer(60))
    add('message', 'other', 'ses_2', answer(70))
    const result = await read()
    if (result.state !== 'read') throw new Error(result.state)
    expect(
      result.records.map((row) => [
        row.requestKey,
        row.inputTokens,
        row.nativeAgentId,
        row.harnessEstimate,
      ])
    ).toEqual([
      ['opencode:m1', 10, undefined, 0.25],
      ['opencode:m2', 20, undefined, undefined],
      ['opencode:child', 50, 'ses_child', undefined],
    ])
    expect(await read('ses_unknown')).toEqual({ state: 'missing' })
  })

  it('says that the database is busy instead of waiting for it', async () => {
    add('message', 'm1', 'ses_1', answer(10))
    db.exec('BEGIN EXCLUSIVE')
    const started = Date.now()
    expect(await read()).toEqual({
      state: 'failed',
      reason: 'database is busy',
    })
    expect(Date.now() - started).toBeLessThan(5_000)
    db.exec('ROLLBACK')
  })
})
