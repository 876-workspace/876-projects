import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { createCodexUsageReader } from './usage-codex.js'

const fixtures = join(import.meta.dirname, '__fixtures__', 'usage-sessions')
const expected = JSON.parse(
  readFileSync(join(fixtures, 'expected.json'), 'utf8')
)

type File = { lines: string[]; agentId?: string }

/** The files of a fixture folder, by session id. */
function files(folder: string) {
  return new Map(
    readdirSync(join(fixtures, folder)).map((name) => [
      name.replace(/^rollout-|\.jsonl$/g, ''),
      readFileSync(join(fixtures, folder, name), 'utf8')
        .trim()
        .split('\n'),
    ])
  )
}

function open(sessionId: string) {
  const reader = createCodexUsageReader({ sessionId, fallbackModel: 'launch' })
  const add = (file: File) => {
    const onLine = reader.openFile({ agentId: file.agentId ?? null })
    return file.lines.map((line) => onLine(line)).every(Boolean)
  }
  return { reader, add }
}

function read(sessionId: string, ...input: File[]) {
  const { reader, add } = open(sessionId)
  const clean = input.map(add).every(Boolean)
  return { records: reader.records(true), total: reader.toolTotal(), clean }
}

const tokens = (records: ReturnType<typeof read>['records']) =>
  records.reduce(
    (sum, row) => sum + (row.inputTokens ?? 0) + (row.outputTokens ?? 0),
    0
  )

function byModel(records: ReturnType<typeof read>['records']) {
  const models: Record<string, [number, number]> = {}
  for (const row of records) {
    const entry = (models[row.rawModel!] ??= [0, 0])
    entry[0] += 1
    entry[1] += tokens([row])
  }
  return models
}

const usage = (input: number, output: number, cached = 0) => ({
  input_tokens: input,
  cached_input_tokens: cached,
  output_tokens: output,
  total_tokens: input + output,
})
let ordinal = 0
const line = (at: string, type: string, payload: object) =>
  JSON.stringify({
    timestamp: `2026-12-01T${at}Z`,
    type,
    ordinal: (ordinal += 1),
    payload,
  })
const event = (at: string, total: number, last: ReturnType<typeof usage>) =>
  line(at, 'event_msg', {
    type: 'token_count',
    info: { total_token_usage: usage(total - 1, 1), last_token_usage: last },
  })

describe('Codex session usage', () => {
  it.each([
    ['codex-repeated-events', 2, 45_247, 45_247],
    ['codex-model-switch', 6, 238_192, 238_192],
    ['codex-records-exceed-events', 5, 151_801, 111_252],
    ['codex-events-only', 2, 45_247, 45_247],
  ])('reads %s', (folder, requests, total, toolTotal) => {
    const [[id, lines]] = files(folder) as unknown as [[string, string[]]]
    const result = read(id, { lines })
    expect(result.clean).toBe(true)
    expect(result.records).toHaveLength(requests)
    expect(tokens(result.records)).toBe(total)
    expect(result.total).toBe(toolTotal)
    const models = expected[folder].by_model
    if (models)
      expect(byModel(result.records)).toEqual(
        Object.fromEntries(
          Object.entries(
            models as Record<string, { requests: number; total_tokens: number }>
          ).map(([model, row]) => [model, [row.requests, row.total_tokens]])
        )
      )
  })

  it.each([
    [
      'codex-fork',
      'e4d542ef-477b-6b85-1ee2-af3c62c72f06',
      '185545e4-b31a-a88d-c0ca-5ce66f5ea6ac',
    ],
    [
      'codex-subagent',
      '01a7f03a-8c23-2628-897f-ed0a00be29d6',
      '7af85d01-7b7b-7987-6eba-91239380887b',
    ],
  ])('adds the sub-agent of %s to its parent', (folder, parent, child) => {
    const lines = files(folder)
    const { records, total } = read(
      parent,
      { lines: lines.get(parent)! },
      { lines: lines.get(child)!, agentId: child }
    )
    const { parent: p, child: c } = expected[folder]
    expect(records).toHaveLength(p.records + c.records)
    expect(tokens(records)).toBe(p.rec_total_tokens + c.rec_total_tokens)
    expect(total).toBe(p.rec_total_tokens + c.rec_total_tokens)
    const own = records.filter((row) => row.nativeAgentId === child)
    expect(own).toHaveLength(c.records)
    expect(own[0]).toMatchObject({
      querySource: 'subagent',
      nativeSessionId: parent,
    })
  })

  it.each(['with its own times', 'at the time of the fork'])(
    'counts only the new event of a fork that copies its parent %s',
    (mode) => {
      const [[parent, copied]] = files('codex-events-only') as unknown as [
        [string, string[]],
      ]
      const history = copied.map((text) =>
        mode === 'with its own times'
          ? text
          : text.replace(
              /"timestamp":"[^"]+"/,
              '"timestamp":"2026-12-01T10:00:00.400Z"'
            )
      )
      const { records, total } = read('fork', {
        lines: [
          line('10:00:00', 'session_meta', {
            id: 'fork',
            forked_from_id: parent,
          }),
          ...history,
          event('10:00:09', 46_000, usage(700, 53)),
        ],
      })
      expect(records).toEqual([
        expect.objectContaining({
          requestKey: `codex:${parent}:46000:45999:1`,
          inputTokens: 700,
          outputTokens: 53,
          rawModel: 'gpt-6.1-sol',
        }),
      ])
      expect(total).toBe(753)
    }
  )

  it('does not count the event that a record repeats after an update', () => {
    const lines = [
      line('10:00:00', 'session_meta', { id: 's' }),
      event('10:00:05', 100, usage(90, 10)),
      event('10:00:09', 250, usage(120, 30, 40)),
      line('10:00:10', 'token_usage_record', {
        response_id: 'resp_1',
        usage: usage(120, 30, 40),
      }),
      event('10:00:11', 250, usage(120, 30, 40)),
      event('10:00:20', 300, usage(45, 5)),
    ]
    const { reader, add } = open('s')
    add({ lines: lines.slice(0, 3) })
    // The last event could still be such a repeat.
    expect(reader.records(false)).toHaveLength(1)
    expect(reader.records(true)).toHaveLength(2)

    const { records } = read('s', { lines })
    expect(records.map((row) => row.requestKey)).toEqual([
      'codex:s:100:99:1',
      'codex:resp_1',
    ])
    expect(records[1]!.rawModel).toBe('launch')
  })

  it('skips a broken count and keeps an absent one unknown', () => {
    const record = (id: string, counts: object) =>
      line('10:00:05', 'token_usage_record', { response_id: id, usage: counts })
    const { records, clean } = read('s', {
      lines: [
        line('10:00:00', 'session_meta', { id: 's' }),
        record('a', { input_tokens: -1, output_tokens: 1 }),
        record('b', { input_tokens: 5, output_tokens: 1 }),
        // More cache than input: the server would refuse the whole batch.
        record('c', usage(5, 1, 9)),
      ],
    })
    expect(clean).toBe(false)
    expect(records).toEqual([
      expect.objectContaining({
        requestKey: 'codex:b',
        cachedInputTokens: null,
        reasoningTokens: null,
      }),
      expect.objectContaining({ inputTokens: 5, cachedInputTokens: null }),
    ])
  })
})
