import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

import { opencodeDataDir } from './session-artifacts.js'
import {
  asRecord,
  readCount,
  readObservedAt,
  type UsageRecord,
} from './usage-session.js'
import type { SessionUsageReader } from './usage-sources.js'

const BUSY_TIMEOUT_MS = 2_000
const SQLITE_BUSY = 5

/** Only these parts of a message leave the database, never its text. */
const MESSAGE_FIELDS = [
  'role',
  'tokens',
  'cost',
  'model',
  'modelID',
  'providerID',
  'time',
] as const

type MessageFields = Partial<Record<(typeof MESSAGE_FIELDS)[number], unknown>>

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null

function modelOf(message: MessageFields): string | null {
  const model = asRecord(message.model)
  const provider = text(model?.providerID) ?? text(message.providerID)
  const id = text(model?.id) ?? text(message.modelID)
  return provider && id ? `${provider}/${id}` : id
}

/** `skip` for a message that is no finished answer, `broken` for bad counts. */
export function readOpencodeMessage(
  id: string,
  message: MessageFields,
  session: {
    nativeSessionId: string
    agentId: string | null
    fallbackModel?: string
  }
): UsageRecord | 'skip' | 'broken' {
  const tokens = asRecord(message.tokens)
  const time = asRecord(message.time)
  if (!tokens || (message.role ?? 'assistant') !== 'assistant') return 'skip'
  if (time?.completed == null) return 'skip'
  const cache = asRecord(tokens.cache)
  const input = readCount(tokens.input)
  const read = readCount(cache?.read)
  const write = readCount(cache?.write)
  const output = readCount(tokens.output)
  const reasoning = readCount(tokens.reasoning)
  if (
    input === undefined ||
    read === undefined ||
    write === undefined ||
    output === undefined ||
    reasoning === undefined
  )
    return 'broken'
  const rawModel = modelOf(message) ?? session.fallbackModel
  const { cost } = message
  return {
    requestKey: `opencode:${id}`,
    source: 'transcript',
    grain: 'request',
    harnessKey: 'opencode',
    nativeSessionId: session.nativeSessionId,
    ...(session.agentId ? { nativeAgentId: session.agentId } : {}),
    querySource: session.agentId ? 'subagent' : 'main',
    ...(rawModel ? { rawModel } : {}),
    // The tool counts the cache beside its input and reasoning beside its output.
    inputTokens: input === null ? null : input + (read ?? 0) + (write ?? 0),
    cachedInputTokens: read,
    cacheWrite5mTokens: write,
    cacheWrite1hTokens: null,
    outputTokens: output === null ? null : output + (reasoning ?? 0),
    reasoningTokens: reasoning,
    // A cost of 0 stands for one that the tool does not know.
    ...(typeof cost === 'number' && Number.isFinite(cost) && cost > 0
      ? { harnessEstimate: cost }
      : {}),
    observedAt: readObservedAt(
      time.completed,
      readObservedAt(time.created, Math.floor(Date.now() / 1000))
    ),
  }
}

function columnsOf(db: DatabaseSync, table: string): Set<string> {
  return new Set(
    db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((row) => String(row.name))
  )
}

/** The sessions that this one started, and those they started. */
function childSessions(db: DatabaseSync, sessionId: string): string[] {
  const tables = ['session', 'session_v2'].filter((table) => {
    const columns = columnsOf(db, table)
    return columns.has('id') && columns.has('parent_id')
  })
  const found = new Set([sessionId])
  for (const id of found)
    for (const table of tables)
      for (const row of db
        .prepare(`SELECT id FROM ${table} WHERE parent_id = ?`)
        .all(id))
        found.add(String(row.id))
  found.delete(sessionId)
  return [...found]
}

type SessionMessages = { id: string; fields: MessageFields | null }[]

/**
 * The messages of one session. Version 2 copied older sessions into its own
 * table and can leave messages out, so the older table is read first.
 */
function sessionMessages(db: DatabaseSync, sessionId: string): SessionMessages {
  const fields = MESSAGE_FIELDS.map((field) => `'$.${field}'`).join(', ')
  const messages = new Map<string, MessageFields | null>()
  for (const table of ['message', 'session_message']) {
    const columns = columnsOf(db, table)
    if (!['id', 'session_id', 'data'].every((name) => columns.has(name)))
      continue
    const rows = db
      .prepare(
        `SELECT id, CASE WHEN json_valid(data) THEN json_extract(data, ${fields}) END AS fields
         FROM ${table} WHERE session_id = ?${columns.has('type') ? " AND type = 'assistant'" : ''}`
      )
      .all(sessionId)
    for (const row of rows) {
      const id = String(row.id)
      if (messages.has(id)) continue
      const values =
        typeof row.fields === 'string'
          ? (JSON.parse(row.fields) as unknown[])
          : null
      messages.set(
        id,
        values &&
          Object.fromEntries(
            MESSAGE_FIELDS.map((field, index) => [
              field,
              values[index] ?? undefined,
            ])
          )
      )
    }
  }
  return [...messages].map(([id, found]) => ({ id, fields: found }))
}

function openDatabase(path: string): DatabaseSync {
  // The bundler would drop the `node:` of an import, and only that name exists.
  const sqlite = process.getBuiltinModule('node:sqlite')
  const db = new sqlite.DatabaseSync(path, { readOnly: true })
  try {
    db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
  } catch (error) {
    db.close()
    throw error
  }
  return db
}

/** OpenCode keeps every session of a user in one database, which can be in use. */
export const opencodeUsageReader: SessionUsageReader = {
  harness: 'opencode',
  async read(input) {
    const folders = new Set(
      [
        input.configDir,
        opencodeDataDir({ ...process.env, HOME: undefined }),
        opencodeDataDir({ HOME: input.homeDir }),
      ].filter((folder) => folder !== null)
    )
    for (const folder of folders) {
      const path = join(folder, 'opencode.db')
      if (!(await stat(path).catch(() => null))?.isFile()) continue
      let db: DatabaseSync | null = null
      try {
        db = openDatabase(path)
        const sessions: [string, string | null][] = [
          [input.nativeSessionId, null],
          ...childSessions(db, input.nativeSessionId)
            .filter((id) => !input.hasOwnExecution?.(id))
            .map((id): [string, string] => [id, id]),
        ]
        const records = new Map<string, UsageRecord>()
        let found = false
        let skipped = 0
        for (const [id, agentId] of sessions)
          for (const message of sessionMessages(db, id)) {
            found = true
            const record = message.fields
              ? readOpencodeMessage(message.id, message.fields, {
                  nativeSessionId: input.nativeSessionId,
                  agentId,
                  fallbackModel: input.fallbackModel,
                })
              : 'broken'
            if (record === 'broken') skipped += 1
            else if (record !== 'skip') records.set(record.requestKey, record)
          }
        if (!found) continue
        if (input.final && skipped > 0) input.onSkipped(skipped)
        return {
          state: 'read',
          records: [...records.values()],
          harnessTotalTokens: null,
        }
      } catch (error) {
        const code = (error as { errcode?: unknown } | null)?.errcode
        // The low byte is the kind of error; the rest is its detail.
        const busy = typeof code === 'number' && (code & 0xff) === SQLITE_BUSY
        return {
          state: 'failed',
          reason: busy ? 'database is busy' : 'database cannot be read',
        }
      } finally {
        db?.close()
      }
    }
    return { state: 'missing' }
  },
}
