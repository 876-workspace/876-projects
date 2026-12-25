import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  claudeModelUsageTotal,
  createClaudeUsageReader,
} from './usage-claude.js'
import type { UsageRecord } from './usage-session.js'

const fixtures = join(import.meta.dirname, '__fixtures__', 'usage-sessions')
const session = '8b284fbe-97e8-6c83-bedb-ade2dee5071c'
const expected = JSON.parse(
  readFileSync(join(fixtures, 'expected.json'), 'utf8')
)
const text = (...path: string[]) =>
  readFileSync(join(fixtures, ...path), 'utf8')

function read(files: { text: string; agentId?: string }[]) {
  const reader = createClaudeUsageReader({ sessionId: session })
  let skipped = 0
  for (const file of files) {
    const onLine = reader.openFile({ agentId: file.agentId ?? null })
    for (const line of file.text.split('\n'))
      if (line.includes(reader.markers[0]!) && !onLine(line)) skipped += 1
  }
  return { records: reader.records(true), skipped }
}

function summary(records: UsageRecord[]) {
  const sum = (key: keyof UsageRecord) =>
    records.reduce((total, row) => total + ((row[key] as number) ?? 0), 0)
  return {
    requests: records.length,
    input: sum('inputTokens'),
    cacheRead: sum('cachedInputTokens'),
    cacheWrite5m: sum('cacheWrite5mTokens'),
    cacheWrite1h: sum('cacheWrite1hTokens'),
    output: sum('outputTokens'),
    reasoning: sum('reasoningTokens'),
  }
}

const line = (usage: object, rest: object = {}, message: object = {}) =>
  JSON.stringify({
    requestId: 'req_1',
    timestamp: '2026-12-02T13:46:14Z',
    message: { id: 'msg_1', model: 'claude-opus-5-5', usage, ...message },
    ...rest,
  })

describe('Claude Code session usage', () => {
  const main = text('claude-subagents', `${session}.jsonl`)
  const folder = join('claude-subagents', session, 'subagents')
  const agents = readdirSync(join(fixtures, folder)).map((name) => ({
    name,
    text: text(folder, name),
    agentId: name.replace(/^agent-|\.jsonl$/g, ''),
  }))

  it('reads a real session and its sub-agents, each request once', () => {
    const { main: mainFigures, subagents } = expected['claude-subagents']
    expect(mainFigures).toMatchObject(summary(read([{ text: main }]).records))
    for (const agent of agents)
      expect(subagents[agent.name]).toMatchObject(
        summary(read([agent]).records)
      )
    const all = read([{ text: main }, ...agents])
    expect(all.skipped).toBe(0)
    expect(all.records).toHaveLength(103)
    const child = all.records.filter((row) => row.querySource === 'subagent')
    expect(child).toHaveLength(49)
    expect(new Set(child.map((row) => row.nativeAgentId)).size).toBe(6)
    expect(new Set(all.records.map((row) => row.nativeSessionId))).toEqual(
      new Set([session])
    )
  })

  it('merges an older copy of the file in either order', () => {
    const copies = ['project-a', 'project-b'].map((project) => ({
      text: text('claude-copied-session', project, `${session}.jsonl`),
    }))
    const { both } = expected['claude-copied-session']
    expect(both).toMatchObject(summary(read(copies).records))
    expect(both).toMatchObject(summary(read(copies.reverse()).records))
  })

  it('keeps the larger output of a repeated line and the agent that ran it', () => {
    const counts = { input_tokens: 2, cache_read_input_tokens: 10 }
    const { records } = read([
      {
        text: [
          line({ ...counts, output_tokens: 1 }),
          line({ ...counts, output_tokens: 90 }),
        ].join('\n'),
      },
      { text: line({ ...counts, output_tokens: 90 }), agentId: 'a1' },
    ])
    expect(records).toEqual([
      expect.objectContaining({
        requestKey: 'claude:req_1',
        inputTokens: 12,
        outputTokens: 90,
        nativeAgentId: 'a1',
        querySource: 'subagent',
      }),
    ])
  })

  it('counts a cache write once whether or not the line gives its lifetime', () => {
    const usage = { input_tokens: 1, cache_creation_input_tokens: 100 }
    const hour = { ephemeral_1h_input_tokens: 70 }
    const writes = (...lines: string[]) =>
      read([{ text: lines.join('\n') }]).records.map((row) => [
        row.inputTokens,
        row.cacheWrite5mTokens,
        row.cacheWrite1hTokens,
      ])
    expect(writes(line(usage))).toEqual([[101, 100, 0]])
    // What the two lifetimes leave open is five minutes.
    expect(writes(line({ ...usage, cache_creation: hour }))).toEqual([
      [101, 30, 70],
    ])
    expect(
      writes(line(usage), line({ ...usage, cache_creation: hour }))
    ).toEqual([[101, 30, 70]])
  })

  it('leaves a count that the line does not have unknown, and skips what it cannot trust', () => {
    const { records, skipped } = read([
      {
        text: [
          line({ input_tokens: 5, output_tokens: 1 }),
          line({ input_tokens: -5, output_tokens: 1 }, { requestId: 'req_2' }),
          line({ input_tokens: 1.5, output_tokens: 1 }, { requestId: 'req_3' }),
          '{"usage": broken',
          line({ output_tokens: 1 }, {}, { model: '<synthetic>' }),
          line(
            { output_tokens: 1 },
            { requestId: undefined },
            { id: undefined }
          ),
          line({ output_tokens: 7 }, { requestId: undefined }, { id: 'msg_9' }),
        ].join('\n'),
      },
    ])
    expect(skipped).toBe(3)
    expect(records.map((row) => row.requestKey)).toEqual([
      'claude:req_1',
      'claude:msg:msg_9',
    ])
    expect(records[0]).toMatchObject({
      inputTokens: 5,
      cachedInputTokens: null,
      reasoningTokens: null,
    })
    expect(records[1]!.inputTokens).toBeNull()
  })

  it('adds the tool total of every model, and takes the zeros of a crash for no total', () => {
    const model = {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadInputTokens: 30,
      cacheCreationInputTokens: 400,
      costUSD: 9,
    }
    expect(claudeModelUsageTotal({ opus: model, haiku: model })).toBe(866)
    expect(claudeModelUsageTotal({ opus: { inputTokens: 0 } })).toBeNull()
    expect(claudeModelUsageTotal(undefined)).toBeNull()
  })
})
