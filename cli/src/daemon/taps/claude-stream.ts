import { basename, isAbsolute, relative, resolve } from 'node:path'

import type { RuntimeEventKind } from '@876/projects/runtime/envelope'
import type { TapAttributes } from '@876/projects/runtime/tap'

import { deriveToolActivity } from '../../integration/hook-activity.js'
import type { HookEvent } from '../../integration/hook-normalize.js'
import type {
  ParsedLine,
  ParsedTapEvent,
  StreamParser,
  StreamParserOptions,
} from './types.js'

const KNOWN_CLAUDE_TYPES = new Set([
  'system',
  'assistant',
  'user',
  'rate_limit_event',
  'result',
])

const PATCH_LINE_PREFIXES = [
  '*** Add File: ',
  '*** Update File: ',
  '*** Delete File: ',
  '*** Move to: ',
] as const

interface OpenToolUse {
  name: string
  isAgent: boolean
  agentKey?: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined
}

function parseJsonObject(line: string): Record<string, unknown> | null {
  if (line.trim().length === 0) return null
  try {
    return asRecord(JSON.parse(line))
  } catch {
    return null
  }
}

function toSeconds(value: number): number {
  return value >= 1e11 ? Math.floor(value / 1000) : Math.floor(value)
}

function resolveAt(
  obj: Record<string, unknown>,
  now?: () => number
): number {
  const raw = obj.timestamp
  if (typeof raw === 'string') {
    const parsedMs = Date.parse(raw)
    if (Number.isFinite(parsedMs)) return Math.floor(parsedMs / 1000)
  } else if (typeof raw === 'number' && Number.isFinite(raw)) {
    return toSeconds(raw)
  }
  return toSeconds(now ? now() : Date.now())
}

function sanitizeTapPath(resolvedCwd: string, rawPath: string): string {
  const trimmed = rawPath.trim()
  if (trimmed.length === 0) return ''
  const target = isAbsolute(trimmed)
    ? resolve(trimmed)
    : resolve(resolvedCwd, trimmed)
  const rel = relative(resolvedCwd, target)
  if (rel.length > 0 && !rel.startsWith('..') && !isAbsolute(rel)) {
    return rel
  }
  return basename(trimmed)
}

function collectPatchPaths(text: string, out: string[]): void {
  let cursor = 0
  while (cursor < text.length) {
    const nextNewline = text.indexOf('\n', cursor)
    const end = nextNewline === -1 ? text.length : nextNewline
    const rawLine =
      end > cursor && text.charCodeAt(end - 1) === 13
        ? text.slice(cursor, end - 1)
        : text.slice(cursor, end)
    for (const prefix of PATCH_LINE_PREFIXES) {
      if (rawLine.startsWith(prefix)) {
        const candidate = rawLine.slice(prefix.length).trim()
        if (candidate.length > 0) out.push(candidate)
        break
      }
    }
    if (nextNewline === -1) break
    cursor = nextNewline + 1
  }
}

function extractFilePaths(
  resolvedCwd: string,
  toolName: string,
  input: Record<string, unknown>
): string[] {
  const rawPaths: string[] = []
  for (const key of ['file_path', 'path', 'notebook_path']) {
    const value = asString(input[key])
    if (value) rawPaths.push(value)
  }
  if (Array.isArray(input.changes)) {
    for (const entry of input.changes) {
      const pathValue = asString(asRecord(entry)?.path)
      if (pathValue) rawPaths.push(pathValue)
    }
  }
  if (Array.isArray(input.files)) {
    for (const entry of input.files) {
      const direct = asString(entry)
      const nested =
        asString(asRecord(entry)?.path) ?? asString(asRecord(entry)?.file_path)
      if (direct) rawPaths.push(direct)
      else if (nested) rawPaths.push(nested)
    }
  }
  if (
    toolName.toLowerCase().includes('patch') ||
    typeof input.patch === 'string'
  ) {
    for (const patchKey of ['patch', 'input', 'diff']) {
      const text = asString(input[patchKey])
      if (text) collectPatchPaths(text, rawPaths)
    }
  }
  const seen = new Set<string>()
  const normalized: string[] = []
  for (const rawPath of rawPaths) {
    const clean = sanitizeTapPath(resolvedCwd, rawPath)
    if (clean.length > 0 && !seen.has(clean)) {
      seen.add(clean)
      normalized.push(clean)
    }
  }
  return normalized
}

function firstKey(value: unknown): string | undefined {
  const record = asRecord(value)
  if (!record) return undefined
  for (const key of Object.keys(record)) {
    if (key.length > 0) return key
  }
  return undefined
}

function isRateLimitReached(obj: Record<string, unknown>): boolean {
  const info = asRecord(obj.rate_limit_info) ?? obj
  const status = asString(info.status) ?? asString(obj.status)
  if (status === 'rejected' || status === 'limit_reached') return true
  return info.limit_reached === true || obj.limit_reached === true
}

function readResetsAt(obj: Record<string, unknown>): number | undefined {
  const info = asRecord(obj.rate_limit_info) ?? obj
  return (
    asNumber(info.resetsAt) ??
    asNumber(info.resets_at) ??
    asNumber(obj.resetsAt) ??
    asNumber(obj.resets_at)
  )
}

/**
 * Creates a line-by-line parser for Claude Code `stream-json` NDJSON output.
 * Extracts privacy-safe runtime tap events and local daemon hook events while
 * never passing raw prompts, command strings, or message text into `taps`.
 */
export function createClaudeStreamParser(
  options: StreamParserOptions
): StreamParser {
  const resolvedCwd = resolve(options.cwd)
  let nativeSessionId = options.nativeSessionId
  const openTools = new Map<string, OpenToolUse>()
  const countedMessages = new Set<string>()
  let turnActive = false
  let turnCount = 0

  const currentTurnId = (): string | undefined =>
    turnActive ? `t${turnCount}` : undefined

  const makeTap = (
    kind: RuntimeEventKind,
    at: number,
    attrs: TapAttributes,
    extra: {
      nativeAgentId?: string
      turnId?: string
      itemId?: string
    } = {}
  ): ParsedTapEvent => ({
    kind,
    at,
    nativeSessionId: nativeSessionId ?? '',
    ...(extra.nativeAgentId ? { nativeAgentId: extra.nativeAgentId } : {}),
    ...(extra.turnId ? { turnId: extra.turnId } : {}),
    ...(extra.itemId ? { itemId: extra.itemId } : {}),
    attrs,
  })

  const handleSystem = (
    obj: Record<string, unknown>,
    at: number,
    parentAgentId: string | undefined,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const subtype = asString(obj.subtype)
    const sessionId = nativeSessionId ?? ''
    if (subtype === 'init') {
      const model = asString(obj.model)
      const version = asString(obj.claude_code_version)
      taps.push(
        makeTap('session.started', at, model ? { model } : {}, {
          nativeAgentId: parentAgentId,
          turnId: currentTurnId(),
        })
      )
      hooks.push({
        kind: 'session-start',
        nativeId: sessionId,
        ...(model ? { model } : {}),
        ...(version ? { version } : {}),
      })
      return
    }
    if (subtype === 'task_started') {
      const agentId = asString(obj.tool_use_id) ?? asString(obj.task_id)
      if (!agentId) return
      const subagentType = asString(obj.subagent_type)
      const description = asString(obj.description)
      taps.push(
        makeTap(
          'subagent.started',
          at,
          {
            ...(subagentType ? { role: subagentType } : {}),
            ...(description ? { title: description } : {}),
          },
          {
            nativeAgentId: agentId,
            turnId: currentTurnId(),
          }
        )
      )
      hooks.push({
        kind: 'subagent-start',
        nativeId: sessionId,
        agentId,
        ...(subagentType ? { agentType: subagentType } : {}),
      })
      return
    }
    if (subtype === 'compact_boundary') {
      taps.push(
        makeTap(
          'compaction.completed',
          at,
          {},
          { nativeAgentId: parentAgentId, turnId: currentTurnId() }
        )
      )
      hooks.push({ kind: 'post-compact', nativeId: sessionId })
    }
  }

  const handleAssistant = (
    obj: Record<string, unknown>,
    at: number,
    parentAgentId: string | undefined,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const sessionId = nativeSessionId ?? ''
    if (!turnActive) {
      turnActive = true
      turnCount += 1
      taps.push(
        makeTap(
          'turn.started',
          at,
          {},
          { nativeAgentId: parentAgentId, turnId: currentTurnId() }
        )
      )
    }

    const turnId = currentTurnId()
    const message = asRecord(obj.message)
    if (!message) return

    const messageId = asString(message.id)
    const model = asString(message.model)
    const usage = asRecord(message.usage)
    if (messageId && usage && !countedMessages.has(messageId)) {
      countedMessages.add(messageId)
      const tokensIn = asNumber(usage.input_tokens)
      const tokensOut = asNumber(usage.output_tokens)
      const tokensCached = asNumber(usage.cache_read_input_tokens)
      taps.push(
        makeTap(
          'model.completed',
          at,
          {
            ...(model ? { model } : {}),
            ...(tokensIn !== undefined ? { tokensIn } : {}),
            ...(tokensOut !== undefined ? { tokensOut } : {}),
            ...(tokensCached !== undefined ? { tokensCached } : {}),
          },
          { nativeAgentId: parentAgentId, turnId }
        )
      )
      hooks.push({
        kind: 'identity',
        nativeId: sessionId,
        ...(model ? { model } : {}),
        ...(parentAgentId ? { agentId: parentAgentId } : {}),
      })
    }

    if (!Array.isArray(message.content)) return
    for (const block of message.content) {
      const item = asRecord(block)
      if (!item || item.type !== 'tool_use') continue
      const toolId = asString(item.id)
      const toolName = asString(item.name)
      if (!toolId || !toolName) continue

      const inputObj = asRecord(item.input) ?? {}
      const isAgent = toolName === 'Agent' || toolName === 'Task'
      openTools.set(toolId, { name: toolName, isAgent, agentKey: parentAgentId })

      const activity = deriveToolActivity(toolName, item.input)
      const filePaths = extractFilePaths(resolvedCwd, toolName, inputObj)
      taps.push(
        makeTap(
          'tool.started',
          at,
          {
            toolName,
            ...(activity ? { commandCategory: activity.kind } : {}),
            ...(filePaths.length > 0 ? { filePaths } : {}),
          },
          { nativeAgentId: parentAgentId, turnId, itemId: toolId }
        )
      )

      // Emit `tool` before `agent-launch` so hook handling on Agent results
      // does not clear the newly recorded pending launch entry.
      hooks.push({
        kind: 'tool',
        nativeId: sessionId,
        toolName,
        toolInput: item.input,
        toolResponse: undefined,
        toolUseId: toolId,
        ...(parentAgentId ? { agentId: parentAgentId } : {}),
      })
      if (isAgent) {
        const description = asString(inputObj.description)
        const subagentType = asString(inputObj.subagent_type)
        const launchModel = asString(inputObj.model)
        const effort = asString(inputObj.effort)
        hooks.push({
          kind: 'agent-launch',
          nativeId: sessionId,
          toolUseId: toolId,
          ...(description ? { description } : {}),
          ...(subagentType ? { subagentType } : {}),
          ...(launchModel ? { model: launchModel } : {}),
          ...(effort ? { effort } : {}),
        })
      }
    }
  }

  const handleUser = (
    obj: Record<string, unknown>,
    at: number,
    parentAgentId: string | undefined,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const message = asRecord(obj.message)
    if (!message || !Array.isArray(message.content)) return
    const sessionId = nativeSessionId ?? ''
    const turnId = currentTurnId()

    for (const block of message.content) {
      const item = asRecord(block)
      if (!item || item.type !== 'tool_result') continue
      const toolUseId = asString(item.tool_use_id)
      if (!toolUseId) continue

      const open = openTools.get(toolUseId)
      if (open) openTools.delete(toolUseId)
      const isError = item.is_error === true
      const status = isError ? 'failed' : 'completed'

      taps.push(
        makeTap(
          isError ? 'tool.failed' : 'tool.completed',
          at,
          {
            ...(open ? { toolName: open.name } : {}),
            status,
          },
          { nativeAgentId: parentAgentId, turnId, itemId: toolUseId }
        )
      )

      if (open?.isAgent) {
        taps.push(
          makeTap(
            'subagent.completed',
            at,
            { status },
            { nativeAgentId: toolUseId, turnId }
          )
        )
        hooks.push({
          kind: 'subagent-stop',
          nativeId: sessionId,
          agentId: toolUseId,
        })
      }
    }
  }

  const handleResult = (
    obj: Record<string, unknown>,
    at: number,
    parentAgentId: string | undefined,
    rawLine: string,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): string => {
    const turnId = currentTurnId()
    turnActive = false
    const subtype = asString(obj.subtype)
    const isError =
      typeof obj.is_error === 'boolean'
        ? obj.is_error
        : subtype !== undefined && subtype !== 'success'
    const durationMs = asNumber(obj.duration_ms)
    const costUsd = asNumber(obj.total_cost_usd)

    taps.push(
      makeTap(
        isError ? 'turn.failed' : 'turn.completed',
        at,
        {
          ...(subtype ? { stopReason: subtype } : {}),
          ...(durationMs !== undefined ? { durationMs } : {}),
          ...(costUsd !== undefined ? { costUsd } : {}),
        },
        { nativeAgentId: parentAgentId, turnId }
      )
    )

    const model = asString(obj.model) ?? firstKey(obj.modelUsage)
    if (model) {
      hooks.push({
        kind: 'identity',
        nativeId: nativeSessionId ?? '',
        model,
        ...(parentAgentId ? { agentId: parentAgentId } : {}),
      })
    }

    return rawLine
  }

  return {
    push(line: string): ParsedLine {
      const obj = parseJsonObject(line)
      if (!obj) return { taps: [], hooks: [] }

      const lineSessionId = asString(obj.session_id)
      let learnedSessionId: string | undefined
      if (lineSessionId && lineSessionId !== nativeSessionId) {
        nativeSessionId = lineSessionId
        learnedSessionId = lineSessionId
      }

      const type = asString(obj.type)
      if (!type || !KNOWN_CLAUDE_TYPES.has(type)) {
        return {
          taps: [],
          hooks: [],
          ...(learnedSessionId ? { nativeSessionId: learnedSessionId } : {}),
          unknown: true,
        }
      }

      const at = resolveAt(obj, options.now)
      const parentAgentId = asString(obj.parent_tool_use_id)
      const taps: ParsedTapEvent[] = []
      const hooks: HookEvent[] = []
      let terminal: string | undefined

      switch (type) {
        case 'system':
          handleSystem(obj, at, parentAgentId, taps, hooks)
          break
        case 'assistant':
          handleAssistant(obj, at, parentAgentId, taps, hooks)
          break
        case 'user':
          handleUser(obj, at, parentAgentId, taps, hooks)
          break
        case 'rate_limit_event':
          if (isRateLimitReached(obj)) {
            const resetsAt = readResetsAt(obj)
            taps.push(
              makeTap(
                'quota.exhausted',
                at,
                resetsAt !== undefined ? { resetsAt } : {},
                { nativeAgentId: parentAgentId, turnId: currentTurnId() }
              )
            )
          }
          break
        case 'result':
          terminal = handleResult(obj, at, parentAgentId, line, taps, hooks)
          break
      }

      return {
        taps,
        hooks,
        ...(learnedSessionId ? { nativeSessionId: learnedSessionId } : {}),
        ...(terminal !== undefined ? { terminal } : {}),
      }
    },
  }
}
