import { basename, isAbsolute, relative, resolve } from 'node:path'

import type { RuntimeEventKind } from '@876/projects/runtime/envelope'
import type { TapAttributes } from '@876/projects/runtime/tap'

import { deriveToolActivity } from '../../integration/hook-activity.js'
import type { HookEvent } from '../../integration/hook-normalize.js'
import { claudeTokenAttributes } from './claude-usage.js'
import type {
  ParsedLine,
  ParsedTapEvent,
  StreamParser,
  StreamParserOptions,
} from './types.js'

const KNOWN_TRANSCRIPT_TYPES = new Set([
  'file-history-snapshot',
  'user',
  'assistant',
  'system',
  'progress',
  'summary',
  'queue-operation',
])

const PATCH_LINE_PREFIXES = [
  '*** Add File: ',
  '*** Update File: ',
  '*** Delete File: ',
  '*** Move to: ',
] as const

const MAX_PATHS_PER_EVENT = 20
const MAX_PATH_LENGTH = 200
const SYNTHETIC_MODEL = '<synthetic>'
const SUBAGENT_PATH_RE = /(?:^|[\\/])subagents[\\/]agent-([^\\/]+)\.jsonl$/

export interface ClaudeTranscriptParserOptions extends StreamParserOptions {
  nativeAgentId?: string
  transcriptPath?: string
}

interface OpenTranscriptTool {
  taskInput?: unknown
  taskOwner?: string
  name: string
  isAgent: boolean
  subagentType?: string
  description?: string
  agentId?: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  return value as Record<string, unknown>
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function toSeconds(epoch: number): number {
  return epoch > 1e12 ? Math.floor(epoch / 1000) : Math.floor(epoch)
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
      normalized.push(
        clean.length > MAX_PATH_LENGTH
          ? clean.slice(0, MAX_PATH_LENGTH)
          : clean
      )
      if (normalized.length >= MAX_PATHS_PER_EVENT) break
    }
  }
  return normalized
}

/** Extracts the native sub-agent id from a Claude `subagents/agent-<id>.jsonl` path. */
export function agentIdFromTranscriptPath(
  transcriptPath: string
): string | undefined {
  const match = SUBAGENT_PATH_RE.exec(transcriptPath)
  return match?.[1]
}

/** Pure parser for Claude Code transcript JSONL files (main and sub-agent sidechains). */
export function createClaudeTranscriptParser(
  options: ClaudeTranscriptParserOptions
): StreamParser {
  const resolvedCwd = resolve(options.cwd)
  const fixedAgentId =
    options.nativeAgentId ??
    (options.transcriptPath
      ? agentIdFromTranscriptPath(options.transcriptPath)
      : undefined)
  const transcriptPath = options.transcriptPath

  let nativeSessionId = options.nativeSessionId
  let sessionStarted = Boolean(fixedAgentId)
  let turnActive = false
  let turnCount = 0
  let turnId: string | undefined

  const countedMessages = new Set<string>()
  const openTools = new Map<string, OpenTranscriptTool>()
  const startedAgents = new Set<string>()
  const agentByToolUseId = new Map<string, string>()

  const currentTurnId = (): string | undefined =>
    turnActive ? turnId : undefined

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

  // The id is the opening line's own, so a parser that starts again never
  // reopens a turn an earlier one left open.
  const startTurn = (
    obj: Record<string, unknown>,
    at: number,
    lineAgentId: string | undefined,
    taps: ParsedTapEvent[]
  ): void => {
    turnActive = true
    turnCount += 1
    turnId = asString(obj.uuid) ?? `t${turnCount}`
    taps.push(
      makeTap('turn.started', at, {}, { nativeAgentId: lineAgentId, turnId })
    )
  }

  const endTurn = (
    kind: 'turn.completed' | 'turn.cancelled',
    at: number,
    lineAgentId: string | undefined,
    taps: ParsedTapEvent[],
    attrs: TapAttributes = {}
  ): void => {
    if (!turnActive) return
    taps.push(
      makeTap(kind, at, attrs, { nativeAgentId: lineAgentId, turnId })
    )
    turnActive = false
  }

  // A sub-agent's line in its parent's file says nothing about the parent's turn.
  const ownsTurn = (obj: Record<string, unknown>) =>
    Boolean(fixedAgentId) || obj.isSidechain !== true

  const maybeStartSession = (
    at: number,
    isSidechain: boolean,
    model: string | undefined,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    if (sessionStarted || isSidechain || fixedAgentId || !nativeSessionId) return
    sessionStarted = true
    taps.push(makeTap('session.started', at, model ? { model } : {}))
    hooks.push({
      kind: 'session-start',
      nativeId: nativeSessionId,
      ...(model ? { model } : {}),
      ...(transcriptPath ? { transcriptPath } : {}),
    })
  }

  const handleAssistant = (
    obj: Record<string, unknown>,
    at: number,
    lineAgentId: string | undefined,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const message = asRecord(obj.message)
    if (!message) return

    const sessionId = nativeSessionId ?? ''
    const messageId = asString(message.id)
    const model = asString(message.model)
    const isSynthetic = model === SYNTHETIC_MODEL

    if (!isSynthetic) {
      maybeStartSession(at, obj.isSidechain === true, model, taps, hooks)
      if (!turnActive) startTurn(obj, at, lineAgentId, taps)
      const usage = asRecord(message.usage)
      if (messageId && usage && !countedMessages.has(messageId)) {
        countedMessages.add(messageId)
        taps.push(
          makeTap(
            'model.completed',
            at,
            {
              ...(model ? { model } : {}),
              ...claudeTokenAttributes(usage),
            },
            { nativeAgentId: lineAgentId, turnId: currentTurnId() }
          )
        )
        if (!(obj.isSidechain === true && !lineAgentId)) {
          hooks.push({
            kind: 'identity',
            nativeId: sessionId,
            ...(model ? { model } : {}),
            ...(lineAgentId ? { agentId: lineAgentId } : {}),
            ...(transcriptPath ? { transcriptPath } : {}),
          })
        }
      }
    }

    if (!Array.isArray(message.content)) return
    const turnId = currentTurnId()

    for (const block of message.content) {
      const item = asRecord(block)
      if (!item || item.type !== 'tool_use') continue
      const toolId = asString(item.id)
      const toolName = asString(item.name)
      if (!toolId || !toolName) continue

      const inputObj = asRecord(item.input) ?? {}
      const isAgent = toolName === 'Agent' || toolName === 'Task'
      const subagentType = isAgent ? asString(inputObj.subagent_type) : undefined
      const description = isAgent ? asString(inputObj.description) : undefined

      const incremental = toolName === 'TaskCreate' || toolName === 'TaskUpdate'
      openTools.set(toolId, {
        ...(incremental
          ? { taskInput: item.input, taskOwner: lineAgentId }
          : {}),
        name: toolName,
        isAgent,
        ...(subagentType ? { subagentType } : {}),
        ...(description ? { description } : {}),
      })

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
          { nativeAgentId: lineAgentId, turnId, itemId: toolId }
        )
      )

      if (incremental) continue
      hooks.push({
        kind: 'tool',
        nativeId: sessionId,
        toolName,
        toolInput: item.input,
        toolResponse: undefined,
        toolUseId: toolId,
        ...(lineAgentId ? { agentId: lineAgentId } : {}),
        ...(transcriptPath ? { transcriptPath } : {}),
      })

      if (isAgent) {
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

    // One message can span lines that all carry its stop reason: the line with
    // the answer's text is the one that ends the turn.
    if (
      ownsTurn(obj) &&
      !isSynthetic &&
      message.stop_reason === 'end_turn' &&
      message.content.some((block) => asRecord(block)?.type === 'text')
    )
      endTurn('turn.completed', at, lineAgentId, taps)
  }

  const handleProgress = (
    obj: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const data = asRecord(obj.data)
    if (!data || data.type !== 'agent_progress') return
    const agentId = asString(data.agentId)
    if (!agentId) return

    const parentToolUseId = asString(obj.parentToolUseID)
    const open = parentToolUseId ? openTools.get(parentToolUseId) : undefined
    if (parentToolUseId) {
      agentByToolUseId.set(parentToolUseId, agentId)
      if (open) open.agentId = agentId
    }
    if (startedAgents.has(agentId)) return
    startedAgents.add(agentId)

    const sessionId = nativeSessionId ?? ''
    taps.push(
      makeTap(
        'subagent.started',
        at,
        {
          ...(open?.subagentType ? { role: open.subagentType } : {}),
          ...(open?.description ? { title: open.description } : {}),
        },
        { nativeAgentId: agentId, turnId: currentTurnId() }
      )
    )
    hooks.push({
      kind: 'subagent-start',
      nativeId: sessionId,
      agentId,
      ...(open?.subagentType ? { agentType: open.subagentType } : {}),
      ...(transcriptPath ? { transcriptPath } : {}),
    })
  }

  const handleUser = (
    obj: Record<string, unknown>,
    at: number,
    lineAgentId: string | undefined,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    maybeStartSession(at, obj.isSidechain === true, undefined, taps, hooks)

    const message = asRecord(obj.message)
    if (!message) return

    const blocks = Array.isArray(message.content)
      ? message.content.map(asRecord)
      : []
    // A prompt starts a new turn. Meta lines, command markers and compact
    // summaries are written by the harness, not asked by anyone.
    if (
      ownsTurn(obj) &&
      obj.isMeta !== true &&
      obj.isCompactSummary !== true &&
      !blocks.some((block) => block?.type === 'tool_result')
    ) {
      const text =
        asString(message.content) ??
        blocks.map((block) => asString(block?.text) ?? '').join('')
      if (text.startsWith('[Request interrupted'))
        endTurn('turn.cancelled', at, lineAgentId, taps)
      else if (text && !text.startsWith('<')) {
        endTurn('turn.completed', at, lineAgentId, taps)
        startTurn(obj, at, lineAgentId, taps)
      }
    }
    if (!Array.isArray(message.content)) return

    const sessionId = nativeSessionId ?? ''
    const turnId = currentTurnId()

    for (const block of message.content) {
      const item = asRecord(block)
      if (!item || item.type !== 'tool_result') continue
      const toolUseId = asString(item.tool_use_id)
      if (!toolUseId) continue

      const open = openTools.get(toolUseId)
      if (open) openTools.delete(toolUseId)
      const mappedAgentId = open?.agentId ?? agentByToolUseId.get(toolUseId)
      agentByToolUseId.delete(toolUseId)

      const isError = item.is_error === true
      if (!isError && open?.taskInput !== undefined) {
        const owner = open.taskOwner ?? lineAgentId
        const content = Array.isArray(item.content)
          ? item.content
              .map((part) => asString(asRecord(part)?.text))
              .join('\n')
          : item.content
        hooks.push({
          kind: 'tool',
          nativeId: sessionId,
          toolName: open.name,
          toolInput: open.taskInput,
          toolResponse: obj.toolUseResult ?? content,
          toolUseId,
          ...(owner ? { agentId: owner } : {}),
          ...(transcriptPath ? { transcriptPath } : {}),
        })
      }
      const status = isError ? 'failed' : 'completed'

      taps.push(
        makeTap(
          isError ? 'tool.failed' : 'tool.completed',
          at,
          {
            ...(open ? { toolName: open.name } : {}),
            status,
          },
          { nativeAgentId: lineAgentId, turnId, itemId: toolUseId }
        )
      )

      if (open?.isAgent || mappedAgentId) {
        const resolvedAgentId = mappedAgentId ?? toolUseId
        taps.push(
          makeTap(
            'subagent.completed',
            at,
            { status },
            { nativeAgentId: resolvedAgentId, turnId }
          )
        )
        hooks.push({
          kind: 'subagent-stop',
          nativeId: sessionId,
          agentId: resolvedAgentId,
          ...(transcriptPath ? { transcriptPath } : {}),
        })
      }
    }
  }

  const handleSystem = (
    obj: Record<string, unknown>,
    at: number,
    lineAgentId: string | undefined,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    maybeStartSession(at, obj.isSidechain === true, undefined, taps, hooks)
    const subtype = asString(obj.subtype)
    const sessionId = nativeSessionId ?? ''

    // Written for some turns only, so the answer's stop reason ends the others.
    if (subtype === 'turn_duration') {
      const durationMs =
        asNumber(obj.durationMs) ?? asNumber(obj.duration_ms)
      endTurn('turn.completed', at, lineAgentId, taps, {
        ...(durationMs !== undefined ? { durationMs } : {}),
      })
      return
    }

    if (subtype === 'compact_boundary') {
      taps.push(
        makeTap(
          'compaction.completed',
          at,
          {},
          { nativeAgentId: lineAgentId, turnId: currentTurnId() }
        )
      )
      hooks.push({ kind: 'post-compact', nativeId: sessionId })
    }
  }

  return {
    push(line: string): ParsedLine {
      const trimmed = line.trim()
      if (trimmed.length === 0) return { taps: [], hooks: [] }

      let raw: unknown
      try {
        raw = JSON.parse(trimmed)
      } catch {
        return { taps: [], hooks: [], unknown: true }
      }

      const obj = asRecord(raw)
      if (!obj) return { taps: [], hooks: [], unknown: true }

      let learnedSessionId: string | undefined
      const rowSessionId =
        asString(obj.sessionId) ?? asString(obj.session_id)
      if (rowSessionId && rowSessionId !== nativeSessionId) {
        nativeSessionId = rowSessionId
        learnedSessionId = rowSessionId
      }

      const type = asString(obj.type)
      if (!type || !KNOWN_TRANSCRIPT_TYPES.has(type)) {
        return {
          taps: [],
          hooks: [],
          ...(learnedSessionId ? { nativeSessionId: learnedSessionId } : {}),
          unknown: true,
        }
      }

      const at = resolveAt(obj, options.now)
      const isSidechain = obj.isSidechain === true
      const lineAgentId =
        fixedAgentId ??
        (isSidechain ? asString(obj.agentId) : asString(obj.parent_tool_use_id))
      const taps: ParsedTapEvent[] = []
      const hooks: HookEvent[] = []

      switch (type) {
        case 'assistant':
          handleAssistant(obj, at, lineAgentId, taps, hooks)
          break
        case 'progress':
          handleProgress(obj, at, taps, hooks)
          break
        case 'user':
          handleUser(obj, at, lineAgentId, taps, hooks)
          break
        case 'system':
          handleSystem(obj, at, lineAgentId, taps, hooks)
          break
      }

      return {
        taps,
        hooks,
        ...(learnedSessionId ? { nativeSessionId: learnedSessionId } : {}),
      }
    },
  }
}
