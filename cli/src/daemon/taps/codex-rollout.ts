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

const KNOWN_ROLLOUT_TYPES = new Set([
  'session_meta',
  'turn_context',
  'event_msg',
  'response_item',
  'compacted',
])

const PATCH_LINE_PREFIXES = [
  '*** Add File: ',
  '*** Update File: ',
  '*** Delete File: ',
  '*** Move to: ',
] as const

const MAX_PATHS_PER_EVENT = 20
const MAX_PATH_LENGTH = 200

export interface CodexRolloutParserOptions extends StreamParserOptions {
  transcriptPath?: string
}

interface OpenRolloutTool {
  toolName: string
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

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      return asRecord(JSON.parse(value)) ?? {}
    } catch {
      return {}
    }
  }
  return asRecord(value) ?? {}
}

function isOutputFailure(payload: Record<string, unknown>): boolean {
  if (payload.is_error === true || payload.status === 'failed') return true
  const raw = payload.output
  if (typeof raw === 'string') {
    if (!raw.trimStart().startsWith('{')) return false
    try {
      const parsed = asRecord(JSON.parse(raw))
      const metaExit = asNumber(asRecord(parsed?.metadata)?.exit_code)
      const directExit = asNumber(parsed?.exit_code)
      const code = metaExit ?? directExit
      return code !== undefined && code !== 0
    } catch {
      return false
    }
  }
  const obj = asRecord(raw)
  const code =
    asNumber(asRecord(obj?.metadata)?.exit_code) ?? asNumber(obj?.exit_code)
  return code !== undefined && code !== 0
}

function deriveRolloutToolActivity(
  toolName: string,
  args: Record<string, unknown>,
  filePaths: string[]
) {
  switch (toolName) {
    case 'exec_command':
    case 'shell_command': {
      const command = asString(args.command) ?? asString(args.cmd) ?? ''
      return deriveToolActivity('exec_command', { ...args, command })
    }
    case 'read_file':
      return deriveToolActivity('Read', args)
    case 'write_file':
    case 'create_file':
      return deriveToolActivity('Write', args)
    case 'edit_file':
      return deriveToolActivity('Edit', args)
    case 'apply_patch':
      return deriveToolActivity('Edit', { file_path: filePaths[0] ?? '' })
    default:
      return deriveToolActivity(toolName, args)
  }
}

function tokenUsageSignature(total: Record<string, unknown> | null): string | null {
  if (!total) return null
  const inTok = asNumber(total.input_tokens)
  const cached = asNumber(total.cached_input_tokens)
  const outTok = asNumber(total.output_tokens)
  const sum = asNumber(total.total_tokens)
  if (
    inTok === undefined &&
    cached === undefined &&
    outTok === undefined &&
    sum === undefined
  ) {
    return null
  }
  return `${inTok ?? ''}:${cached ?? ''}:${outTok ?? ''}:${sum ?? ''}`
}

/** Pure parser for Codex rollout JSONL files under `~/.codex/sessions/`. */
export function createCodexRolloutParser(
  options: CodexRolloutParserOptions
): StreamParser {
  const resolvedCwd = resolve(options.cwd)
  const transcriptPath = options.transcriptPath

  let nativeSessionId = options.nativeSessionId
  let sessionStarted = false
  let activeModel: string | undefined
  let activeEffort: string | undefined
  let lastIdentityKey: string | undefined
  let turnActive = false
  let turnCount = 0
  let activeTurnId: string | undefined
  let lastTokenSignature: string | null = null

  const openCalls = new Map<string, OpenRolloutTool>()

  const currentTurnId = (): string | undefined =>
    turnActive ? (activeTurnId ?? `t${turnCount}`) : undefined

  const makeTap = (
    kind: RuntimeEventKind,
    at: number,
    attrs: TapAttributes,
    extra: {
      turnId?: string
      itemId?: string
    } = {}
  ): ParsedTapEvent => ({
    kind,
    at,
    nativeSessionId: nativeSessionId ?? '',
    ...(extra.turnId ? { turnId: extra.turnId } : {}),
    ...(extra.itemId ? { itemId: extra.itemId } : {}),
    attrs,
  })

  const handleSessionMeta = (
    payload: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): string | undefined => {
    let learnedSessionId: string | undefined
    const sessionId = asString(payload.id)
    if (sessionId && sessionId !== nativeSessionId) {
      nativeSessionId = sessionId
      learnedSessionId = sessionId
    }
    const model = asString(payload.model)
    if (model) activeModel = model

    if (!sessionStarted && nativeSessionId) {
      sessionStarted = true
      taps.push(
        makeTap('session.started', at, activeModel ? { model: activeModel } : {})
      )
      hooks.push({
        kind: 'session-start',
        nativeId: nativeSessionId,
        ...(activeModel ? { model: activeModel } : {}),
        ...(transcriptPath ? { transcriptPath } : {}),
      })
      if (activeModel) lastIdentityKey = `${activeModel}:`
    }
    return learnedSessionId
  }

  const handleTurnContext = (
    payload: Record<string, unknown>,
    hooks: HookEvent[]
  ): void => {
    const model = asString(payload.model)
    const effort = asString(payload.effort)
    if (model) activeModel = model
    if (effort) activeEffort = effort
    const key = `${activeModel ?? ''}:${activeEffort ?? ''}`
    if (!nativeSessionId || (!activeModel && !activeEffort) || key === lastIdentityKey) {
      return
    }
    lastIdentityKey = key
    hooks.push({
      kind: 'identity',
      nativeId: nativeSessionId,
      ...(activeModel ? { model: activeModel } : {}),
      ...(activeEffort ? { effort: activeEffort } : {}),
      ...(transcriptPath ? { transcriptPath } : {}),
    })
  }

  const handleEventMsg = (
    payload: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const evType = asString(payload.type)
    switch (evType) {
      case 'task_started': {
        turnActive = true
        turnCount += 1
        activeTurnId = asString(payload.turn_id) ?? `t${turnCount}`
        taps.push(makeTap('turn.started', at, {}, { turnId: activeTurnId }))
        break
      }
      case 'task_complete': {
        const turnId = asString(payload.turn_id) ?? currentTurnId()
        turnActive = false
        activeTurnId = undefined
        taps.push(makeTap('turn.completed', at, {}, { turnId }))
        break
      }
      case 'turn_aborted': {
        const turnId = asString(payload.turn_id) ?? currentTurnId()
        turnActive = false
        activeTurnId = undefined
        taps.push(
          makeTap(
            'turn.cancelled',
            at,
            { status: 'cancelled' },
            { turnId }
          )
        )
        break
      }
      case 'context_compacted': {
        taps.push(
          makeTap('compaction.completed', at, {}, { turnId: currentTurnId() })
        )
        hooks.push({
          kind: 'post-compact',
          nativeId: nativeSessionId ?? '',
        })
        break
      }
      case 'token_count': {
        const info = asRecord(payload.info)
        const lastUsage = asRecord(
          info?.last_token_usage ?? payload.last_token_usage
        )
        if (!lastUsage) break
        const sig = tokenUsageSignature(asRecord(info?.total_token_usage))
        if (sig !== null && sig === lastTokenSignature) break
        if (sig !== null) lastTokenSignature = sig

        const tokensIn = asNumber(lastUsage.input_tokens)
        const tokensOut = asNumber(lastUsage.output_tokens)
        const tokensCached = asNumber(lastUsage.cached_input_tokens)
        taps.push(
          makeTap(
            'model.completed',
            at,
            {
              ...(activeModel ? { model: activeModel } : {}),
              ...(tokensIn !== undefined ? { tokensIn } : {}),
              ...(tokensOut !== undefined ? { tokensOut } : {}),
              ...(tokensCached !== undefined ? { tokensCached } : {}),
            },
            { turnId: currentTurnId() }
          )
        )
        break
      }
    }
  }

  const handleResponseItem = (
    payload: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const itemType = asString(payload.type)
    const turnId = currentTurnId()

    switch (itemType) {
      case 'function_call': {
        const callId = asString(payload.call_id) ?? asString(payload.id)
        const toolName = asString(payload.name)
        if (!toolName) break

        const args = parseJsonObject(payload.arguments)
        const filePaths = extractFilePaths(resolvedCwd, toolName, args)
        const activity = deriveRolloutToolActivity(toolName, args, filePaths)
        if (callId) openCalls.set(callId, { toolName })

        taps.push(
          makeTap(
            'tool.started',
            at,
            {
              toolName,
              ...(activity ? { commandCategory: activity.kind } : {}),
              ...(filePaths.length > 0 ? { filePaths } : {}),
            },
            { turnId, itemId: callId }
          )
        )

        const normalizedToolInput =
          toolName === 'exec_command' &&
          typeof args.cmd === 'string' &&
          typeof args.command !== 'string'
            ? { ...args, command: args.cmd }
            : args
        hooks.push({
          kind: 'tool',
          nativeId: nativeSessionId ?? '',
          toolName,
          toolInput: normalizedToolInput,
          toolResponse: undefined,
          ...(callId ? { toolUseId: callId } : {}),
          ...(transcriptPath ? { transcriptPath } : {}),
        })
        break
      }
      case 'custom_tool_call': {
        const callId = asString(payload.call_id) ?? asString(payload.id)
        const toolName = asString(payload.name) ?? 'custom_tool'
        const rawInput =
          typeof payload.input === 'string'
            ? { input: payload.input }
            : (asRecord(payload.input) ?? {})
        const filePaths = extractFilePaths(resolvedCwd, toolName, rawInput)
        const activity = deriveRolloutToolActivity(toolName, rawInput, filePaths)
        if (callId) openCalls.set(callId, { toolName })

        taps.push(
          makeTap(
            'tool.started',
            at,
            {
              toolName,
              ...(activity ? { commandCategory: activity.kind } : {}),
              ...(filePaths.length > 0 ? { filePaths } : {}),
            },
            { turnId, itemId: callId }
          )
        )
        hooks.push({
          kind: 'tool',
          nativeId: nativeSessionId ?? '',
          toolName,
          toolInput:
            filePaths.length > 0 ? { file_path: filePaths[0] } : {},
          toolResponse: undefined,
          ...(callId ? { toolUseId: callId } : {}),
          ...(transcriptPath ? { transcriptPath } : {}),
        })
        break
      }
      case 'function_call_output':
      case 'custom_tool_call_output': {
        const callId = asString(payload.call_id) ?? asString(payload.id)
        const open = callId ? openCalls.get(callId) : undefined
        if (callId && open) openCalls.delete(callId)
        const isError = isOutputFailure(payload)
        taps.push(
          makeTap(
            isError ? 'tool.failed' : 'tool.completed',
            at,
            {
              ...(open ? { toolName: open.toolName } : {}),
              status: isError ? 'failed' : 'completed',
            },
            { turnId, itemId: callId }
          )
        )
        break
      }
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

      const type = asString(obj.type)
      if (!type || !KNOWN_ROLLOUT_TYPES.has(type)) {
        return { taps: [], hooks: [], unknown: true }
      }

      const at = resolveAt(obj, options.now)
      const payload = asRecord(obj.payload) ?? {}
      const taps: ParsedTapEvent[] = []
      const hooks: HookEvent[] = []
      let learnedSessionId: string | undefined

      switch (type) {
        case 'session_meta':
          learnedSessionId = handleSessionMeta(payload, at, taps, hooks)
          break
        case 'turn_context':
          handleTurnContext(payload, hooks)
          break
        case 'event_msg':
          handleEventMsg(payload, at, taps, hooks)
          break
        case 'response_item':
          handleResponseItem(payload, at, taps, hooks)
          break
        case 'compacted':
          taps.push(
            makeTap('compaction.completed', at, {}, { turnId: currentTurnId() })
          )
          hooks.push({
            kind: 'post-compact',
            nativeId: nativeSessionId ?? '',
          })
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
