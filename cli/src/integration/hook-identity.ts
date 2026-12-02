import { execFile } from 'node:child_process'
import { open, readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { parse } from 'smol-toml'

import { readTextFile } from '../harnesses/shared.js'
import type { HookHarness } from './hook-normalize.js'

const exec = promisify(execFile)
const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const NON_ASSISTANT_TRANSCRIPT_TYPES = new Set([
  'user',
  'progress',
  'system',
  'summary',
  'file-history-snapshot',
  'queue-operation',
])

function validTranscriptModel(value: unknown): string | undefined {
  const clean = text(value)
  if (!clean) return undefined
  if (clean.length < 2 || clean.length > 120) return undefined
  if (/[<>\s]/.test(clean) || clean.includes('synthetic')) return undefined
  return clean
}

function extractTranscriptLineModel(rawLine: string): string | undefined {
  const line = rawLine.trim()
  if (!line || !line.includes('"model"')) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return undefined
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return undefined
  const obj = parsed as Record<string, unknown>
  if (obj.isSidechain === true) return undefined
  const type = typeof obj.type === 'string' ? obj.type : undefined
  // Codex transcripts record the turn's model on `turn_context.payload.model`.
  if (type === 'turn_context') {
    const payload =
      obj.payload && typeof obj.payload === 'object'
        ? (obj.payload as Record<string, unknown>)
        : null
    return validTranscriptModel(payload?.model)
  }
  if (type && NON_ASSISTANT_TRANSCRIPT_TYPES.has(type)) return undefined
  const message =
    obj.message && typeof obj.message === 'object'
      ? (obj.message as Record<string, unknown>)
      : null
  if (message) {
    if (
      typeof message.role === 'string' &&
      message.role !== 'assistant'
    )
      return undefined
    const msgModel = validTranscriptModel(message.model)
    if (msgModel) return msgModel
  }
  if (!type || type === 'assistant') {
    return validTranscriptModel(obj.model)
  }
  return undefined
}

/**
 * The model the harness last answered with, read from the tail of its session
 * transcript. Claude Code and Codex record the exact model id on every turn,
 * while hook payloads often omit it; sidechains, tool inputs/results, and
 * synthetic entries (`<synthetic>`) are skipped, and an unreadable transcript
 * yields nothing rather than a guess.
 */
export async function transcriptModel(
  path: string | undefined
): Promise<string | undefined> {
  if (!path) return undefined
  try {
    const handle = await open(path, 'r')
    try {
      const { size } = await handle.stat()
      const length = Math.min(size, 256 * 1024)
      if (length <= 0) return undefined
      const buffer = Buffer.alloc(length)
      await handle.read(buffer, 0, length, size - length)
      const lines = buffer.toString('utf8').split('\n')
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const found = extractTranscriptLineModel(lines[i] ?? '')
        if (found) return found
      }
      return undefined
    } finally {
      await handle.close()
    }
  } catch {
    return undefined
  }
}

// Verified 2026-10-25: learn.chatgpt.com/docs/developer-settings.
// Config is a fallback; hook payload identity wins over configured defaults.
export async function readHookIdentity(
  harness: HookHarness,
  deps: { homeDir: string; env: Record<string, string | undefined> }
): Promise<{ model?: string; effort?: string; version?: string }> {
  const result: { model?: string; effort?: string; version?: string } = {}
  if (harness === 'claude-code') result.effort = text(deps.env.CLAUDE_EFFORT)
  if (harness === 'codex') {
    const config = await readTextFile(
      join(deps.env.CODEX_HOME ?? join(deps.homeDir, '.codex'), 'config.toml')
    )
    if (config) {
      const parsed = parse(config)
      result.model = text(parsed.model)
      result.effort = text(parsed.model_reasoning_effort)
    }
  }
  const binary = {
    'claude-code': 'claude',
    codex: 'codex',
    opencode: 'opencode',
    agy: 'agy',
    gemini: 'gemini',
    cursor: 'cursor',
  }[harness]
  try {
    const { stdout } = await exec(binary, ['--version'], {
      timeout: 300,
      maxBuffer: 4096,
      env: deps.env,
    })
    result.version = stdout.match(/\b\d+\.\d+\.\d+(?:[-+][\w.-]+)?\b/)?.[0]
  } catch {
    // A missing executable/version must not prevent the session from appearing.
  }
  return result
}

export interface SubagentMeta {
  description?: string
  toolUseId?: string
  model?: string
  agentType?: string
  finished?: boolean
}

/**
 * Claude Code writes `<session>/subagents/agent-<id>.meta.json` beside the
 * transcript when it spawns a sub-agent (observed locally 2026-10-31; not a
 * documented contract). It names the launching tool use exactly, which makes
 * correlation with the Agent tool's PreToolUse safe. Only those five keys are
 * read, every value is length-capped, and anything unreadable yields null.
 */
export async function subagentMeta(
  transcriptPath: string | undefined,
  agentId: string
): Promise<SubagentMeta | null> {
  if (!transcriptPath || !/^[\w-]{1,100}$/.test(agentId)) return null
  try {
    const session = basename(transcriptPath).replace(/\.jsonl$/, '')
    const name = agentId.startsWith('agent-') ? agentId : `agent-${agentId}`
    const raw: unknown = JSON.parse(
      await readFile(
        join(
          dirname(transcriptPath),
          session,
          'subagents',
          `${name}.meta.json`
        ),
        { encoding: 'utf8', flag: 'r' }
      )
    )
    if (typeof raw !== 'object' || raw === null) return null
    const field = (key: string, max: number) => {
      const value = (raw as Record<string, unknown>)[key]
      return typeof value === 'string' && value.trim()
        ? value.trim().slice(0, max)
        : undefined
    }
    const finished = (raw as Record<string, unknown>).finished
    return {
      description: field('description', 200),
      toolUseId: field('toolUseId', 100),
      model: field('model', 120),
      agentType: field('agentType', 120),
      ...(typeof finished === 'boolean' ? { finished } : {}),
    }
  } catch {
    return null
  }
}
