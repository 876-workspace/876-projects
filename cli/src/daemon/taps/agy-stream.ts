import { basename, isAbsolute, relative, resolve } from 'node:path'

import type { RuntimeEventKind } from '@876/projects/runtime/envelope'
import type { TapAttributes } from '@876/projects/runtime/tap'

import { deriveToolActivity } from '../../integration/hook-activity.js'
import {
  mapNativeTodos,
  type HookEvent,
} from '../../integration/hook-normalize.js'
import { parseQuotaReset } from '../quota.js'
import { fitParts, readCount } from '../usage-session.js'
import type {
  OutputUsage,
  ParsedLine,
  ParsedTapEvent,
  StreamParser,
  StreamParserOptions,
} from './types.js'

const KNOWN_AGY_EVENTS = new Set(['init', 'step_update', 'result'])

const FILE_PATH_KEYS = [
  'Path',
  'TargetFile',
  'FilePath',
  'AbsolutePath',
  'file_path',
  'filePath',
  'path',
  'notebook_path',
  'File',
] as const

const PATCH_LINE_PREFIXES = [
  '*** Add File: ',
  '*** Update File: ',
  '*** Delete File: ',
  '*** Move to: ',
] as const

const AGY_ACTIVITY_TOOL_ALIASES: Record<string, string> = {
  run_command: 'Bash',
  run_in_terminal: 'Bash',
  read_file: 'Read',
  view_file: 'Read',
  view_file_outline: 'Read',
  view_code_item: 'Read',
  read_terminal: 'Read',
  replace_file_content: 'Edit',
  multi_replace_file_content: 'Edit',
  write_to_file: 'Edit',
  edit_file: 'Edit',
  grep_search: 'Grep',
  find_by_name: 'Grep',
  list_dir: 'Grep',
}

const AGY_ERROR_PREFIX = 'AGY_ERROR:'
const RESOURCE_EXHAUSTED_PATTERN = /resource[_ ]exhausted/i

interface OpenAgyTool {
  name: string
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
  const step = asRecord(obj.step_update)
  const raw = obj.timestamp ?? step?.timestamp
  if (typeof raw === 'string') {
    const parsedMs = Date.parse(raw)
    if (Number.isFinite(parsedMs)) return Math.floor(parsedMs / 1000)
  } else if (typeof raw === 'number' && Number.isFinite(raw)) {
    return toSeconds(raw)
  }
  return toSeconds(now ? now() : Date.now())
}

function durationMsFrom(record: Record<string, unknown>): number | undefined {
  const ms = asNumber(record.duration_ms)
  if (ms !== undefined && ms >= 0) return Math.round(ms)
  const seconds = asNumber(record.duration_seconds)
  if (seconds !== undefined && seconds >= 0) return Math.round(seconds * 1000)
  return undefined
}

function sanitizeTapPath(resolvedCwd: string, rawPath: string): string {
  const trimmed = rawPath.trim()
  if (trimmed.length === 0) return ''
  const target = isAbsolute(trimmed)
    ? resolve(trimmed)
    : resolve(resolvedCwd, trimmed)
  const rel = relative(resolvedCwd, target)
  if (rel.length === 0) return ''
  if (!rel.startsWith('..') && !isAbsolute(rel)) {
    return rel
  }
  return basename(trimmed)
}

function collectPatchPaths(text: string, out: string[]): void {
  let cursor = 0
  while (cursor < text.length) {
    const newlinePos = text.indexOf('\n', cursor)
    const end = newlinePos === -1 ? text.length : newlinePos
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
    if (newlinePos === -1) break
    cursor = newlinePos + 1
  }
}

function extractToolPaths(
  resolvedCwd: string,
  toolName: string,
  params: Record<string, unknown>
): { filePaths: string[]; firstRawPath?: string } {
  const rawPaths: string[] = []
  for (const key of FILE_PATH_KEYS) {
    const value = asString(params[key])
    if (value) rawPaths.push(value)
  }
  if (Array.isArray(params.changes)) {
    for (const entry of params.changes) {
      const rec = asRecord(entry)
      const value = asString(rec?.path) ?? asString(rec?.Path)
      if (value) rawPaths.push(value)
    }
  }
  if (Array.isArray(params.files)) {
    for (const entry of params.files) {
      const direct = asString(entry)
      const rec = asRecord(entry)
      const nested =
        asString(rec?.path) ??
        asString(rec?.Path) ??
        asString(rec?.file_path) ??
        asString(rec?.TargetFile)
      if (direct) rawPaths.push(direct)
      else if (nested) rawPaths.push(nested)
    }
  }
  if (
    toolName.toLowerCase().includes('patch') ||
    typeof params.patch === 'string'
  ) {
    for (const patchKey of ['patch', 'input', 'diff']) {
      const text = asString(params[patchKey])
      if (text) collectPatchPaths(text, rawPaths)
    }
  }
  const seen = new Set<string>()
  const filePaths: string[] = []
  for (const rawPath of rawPaths) {
    const clean = sanitizeTapPath(resolvedCwd, rawPath)
    if (clean.length > 0 && !seen.has(clean)) {
      seen.add(clean)
      filePaths.push(clean)
    }
  }
  return { filePaths, firstRawPath: rawPaths[0] }
}

function deriveAgyCommandCategory(
  toolName: string,
  params: Record<string, unknown>,
  firstRawPath: string | undefined
): string | undefined {
  const bare = (toolName.split(/__|\./).pop() ?? toolName).toLowerCase()
  const canonical = AGY_ACTIVITY_TOOL_ALIASES[bare] ?? toolName
  const command = asString(params.CommandLine) ?? asString(params.command)
  const input: Record<string, unknown> = {}
  if (command) input.command = command
  if (firstRawPath) input.file_path = firstRawPath
  return deriveToolActivity(canonical, input)?.kind
}

function extractConversationId(obj: Record<string, unknown>): string | undefined {
  return (
    asString(obj.conversation_id) ??
    asString(asRecord(obj.init)?.conversation_id) ??
    asString(asRecord(obj.step_update)?.conversation_id) ??
    asString(asRecord(obj.result)?.conversation_id) ??
    asString(obj.session_id)
  )
}

type AgyCounts = Pick<
  OutputUsage,
  'inputTokens' | 'cachedInputTokens' | 'outputTokens' | 'reasoningTokens'
>

/**
 * The counts of a usage object, null when a count is broken or nothing was
 * used. The tool counts cache reads beside its input, and leaves them out of
 * its own total; output holds thinking.
 */
function readAgyUsage(usage: Record<string, unknown>): AgyCounts | null {
  const input = readCount(usage.input_tokens)
  const cached = readCount(
    usage.cache_read_tokens ?? usage.cache_read_input_tokens
  )
  const output = readCount(usage.output_tokens)
  const thinking = readCount(usage.thinking_tokens)
  if (
    input === undefined ||
    cached === undefined ||
    output === undefined ||
    thinking === undefined ||
    !(input || cached || output)
  )
    return null
  return fitParts({
    inputTokens: input === null ? null : input + (cached ?? 0),
    cachedInputTokens: cached,
    outputTokens: output,
    reasoningTokens: thinking,
  })
}

function usageAttrs(
  counts: AgyCounts,
  model: string | undefined,
  durationMs: number | undefined
): TapAttributes {
  const { inputTokens, outputTokens, cachedInputTokens } = counts
  return {
    ...(model ? { model } : {}),
    ...(inputTokens != null ? { tokensIn: inputTokens } : {}),
    ...(outputTokens != null ? { tokensOut: outputTokens } : {}),
    ...(cachedInputTokens != null ? { tokensCached: cachedInputTokens } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
  }
}

/**
 * The hook payload keeps parameters out, except the native checklist: its
 * titles and statuses are what the live view shows as the agent's plan.
 */
function hookToolInput(
  toolName: string,
  params: Record<string, unknown>,
  firstRawPath: string | undefined
): Record<string, unknown> {
  const todos = mapNativeTodos(toolName, params)
  if (todos) return { steps: todos }
  return firstRawPath ? { path: firstRawPath } : {}
}

function isToolFailure(
  state: string | undefined,
  step: Record<string, unknown>,
  toolInfo: Record<string, unknown> | null
): { failed: boolean; cancelled: boolean } {
  if (state === 'CANCELLED' || state === 'CANCELED') {
    return { failed: true, cancelled: true }
  }
  const exitCode = asNumber(toolInfo?.exit_code) ?? asNumber(step.exit_code)
  const statusLower = asString(step.status)?.toLowerCase()
  const failed =
    state === 'FAILED' ||
    state === 'ERROR' ||
    statusLower === 'failed' ||
    statusLower === 'error' ||
    step.is_error === true ||
    toolInfo?.is_error === true ||
    (step.error !== undefined && step.error !== null && step.error !== false) ||
    (toolInfo?.error !== undefined &&
      toolInfo?.error !== null &&
      toolInfo?.error !== false) ||
    (exitCode !== undefined && exitCode !== 0)
  return { failed, cancelled: false }
}

/**
 * Creates a line-by-line parser for Antigravity `stream-json` NDJSON output.
 * Extracts privacy-safe runtime tap events and local daemon hook events while
 * discarding prompts, text deltas, command strings, parameters, and tool output.
 */
export function createAgyStreamParser(
  options: StreamParserOptions
): StreamParser {
  const resolvedCwd = resolve(options.cwd)
  let nativeSessionId = options.nativeSessionId
  let currentModel: string | undefined
  const openTools = new Map<string, OpenAgyTool>()
  const countedSteps = new Set<number>()
  let turnActive = false
  let turnCount = 0
  let turnSawUsage = false
  let runSawStepUsage = false
  let unnumberedSteps = 0

  const currentTurnId = (): string | undefined =>
    turnActive ? `t${turnCount}` : undefined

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

  const ensureTurnStarted = (at: number, taps: ParsedTapEvent[]): void => {
    if (turnActive) return
    turnActive = true
    turnCount += 1
    turnSawUsage = false
    taps.push(makeTap('turn.started', at, {}, { turnId: currentTurnId() }))
  }

  const handleInit = (
    obj: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const init = asRecord(obj.init) ?? obj
    const model = asString(init.model)
    if (model) currentModel = model
    taps.push(
      makeTap('session.started', at, model ? { model } : {}, {
        turnId: currentTurnId(),
      })
    )
    hooks.push({
      kind: 'session-start',
      nativeId: nativeSessionId ?? '',
      ...(model ? { model } : {}),
    })
  }

  const handleToolStep = (
    step: Record<string, unknown>,
    state: string | undefined,
    stepIndex: number | undefined,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const toolInfo = asRecord(step.tool_info)
    const toolName = asString(step.tool_name) ?? asString(toolInfo?.name)
    const itemId =
      asString(step.tool_use_id) ??
      asString(toolInfo?.id) ??
      asString(step.id) ??
      (stepIndex !== undefined ? `step-${stepIndex}` : undefined)
    if (!toolName || !itemId) return

    const params = asRecord(toolInfo?.parameters) ?? {}
    const { filePaths, firstRawPath } = extractToolPaths(
      resolvedCwd,
      toolName,
      params
    )

    if (
      state === 'ACTIVE' ||
      state === 'RUNNING' ||
      state === 'IN_PROGRESS' ||
      state === 'PENDING'
    ) {
      if (openTools.has(itemId)) return
      openTools.set(itemId, { name: toolName })
      const commandCategory = deriveAgyCommandCategory(
        toolName,
        params,
        firstRawPath
      )
      taps.push(
        makeTap(
          'tool.started',
          at,
          {
            toolName,
            ...(commandCategory ? { commandCategory } : {}),
            ...(filePaths.length > 0 ? { filePaths } : {}),
          },
          { turnId: currentTurnId(), itemId }
        )
      )
      hooks.push({
        kind: 'tool',
        nativeId: nativeSessionId ?? '',
        toolName,
        toolInput: hookToolInput(toolName, params, firstRawPath),
        toolResponse: undefined,
        toolUseId: itemId,
      })
      return
    }

    if (
      state === 'DONE' ||
      state === 'COMPLETED' ||
      state === 'FAILED' ||
      state === 'ERROR' ||
      state === 'CANCELLED' ||
      state === 'CANCELED'
    ) {
      const open = openTools.get(itemId)
      if (open) openTools.delete(itemId)
      const resolvedName = open?.name ?? toolName
      // A checklist update that only ever shows as finished still syncs.
      const todos = open ? null : mapNativeTodos(toolName, params)
      if (todos)
        hooks.push({
          kind: 'tool',
          nativeId: nativeSessionId ?? '',
          toolName,
          toolInput: { steps: todos },
          toolResponse: undefined,
          toolUseId: itemId,
        })
      const { failed, cancelled } = isToolFailure(state, step, toolInfo)
      const status = cancelled ? 'cancelled' : failed ? 'failed' : 'completed'
      const durationMs = durationMsFrom(step)
      taps.push(
        makeTap(
          failed ? 'tool.failed' : 'tool.completed',
          at,
          {
            toolName: resolvedName,
            status,
            ...(durationMs !== undefined ? { durationMs } : {}),
          },
          { turnId: currentTurnId(), itemId }
        )
      )
    }
  }

  const handleStepUpdate = (
    obj: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): OutputUsage | undefined => {
    const step = asRecord(obj.step_update)
    if (!step) return
    const stepType = asString(step.step_type)
    const state = asString(step.state)?.toUpperCase()
    const stepIndex = asNumber(step.step_index)

    if (stepType === 'user_input') {
      ensureTurnStarted(at, taps)
      return
    }

    if (stepType === 'agent_response') ensureTurnStarted(at, taps)
    const stepModel = asString(step.model)
    if (stepModel) currentModel = stepModel
    // Not only answers use tokens; a checkpoint does too.
    const rawUsage = asRecord(step.usage)
    const counts = rawUsage && readAgyUsage(rawUsage)
    let usage: OutputUsage | undefined
    if (counts) {
      runSawStepUsage = true
      turnSawUsage = true
      usage = {
        harness: 'agy',
        id: String(stepIndex ?? `u${(unnumberedSteps += 1)}`),
        grain: 'turn',
        ...(currentModel ? { rawModel: currentModel } : {}),
        ...counts,
        observedAt: at,
      }
      if (stepIndex === undefined || !countedSteps.has(stepIndex)) {
        if (stepIndex !== undefined) countedSteps.add(stepIndex)
        taps.push(
          makeTap(
            'model.completed',
            at,
            usageAttrs(counts, currentModel, durationMsFrom(step)),
            { turnId: currentTurnId() }
          )
        )
      }
    }

    if (stepType === 'tool') {
      ensureTurnStarted(at, taps)
      handleToolStep(step, state, stepIndex, at, taps, hooks)
    }
    return usage
  }

  const handleResult = (
    obj: Record<string, unknown>,
    at: number,
    rawLine: string,
    taps: ParsedTapEvent[]
  ): Pick<ParsedLine, 'terminal' | 'usage' | 'harnessTotalTokens'> => {
    const resultObj = asRecord(obj.result) ?? obj
    const turnId = currentTurnId()
    const rawStatus = asString(resultObj.status)
    const statusLower = rawStatus?.toLowerCase()
    const isError =
      resultObj.is_error === true ||
      statusLower === 'error' ||
      statusLower === 'failed' ||
      (resultObj.error !== undefined && resultObj.error !== null)

    const rawUsage = asRecord(resultObj.usage)
    const counts = rawUsage && readAgyUsage(rawUsage)
    if (!turnSawUsage && counts)
      taps.push(
        makeTap(
          'model.completed',
          at,
          usageAttrs(counts, currentModel, undefined),
          { turnId }
        )
      )
    // The result adds up the whole run, so it only checks what the steps said.
    const reported: Pick<ParsedLine, 'usage' | 'harnessTotalTokens'> = !counts
      ? {}
      : runSawStepUsage
        ? {
            harnessTotalTokens:
              (counts.inputTokens ?? 0) + (counts.outputTokens ?? 0),
          }
        : {
            usage: {
              harness: 'agy',
              id: 'run',
              grain: 'session-total',
              ...(currentModel ? { rawModel: currentModel } : {}),
              ...counts,
              observedAt: at,
            },
          }

    turnActive = false
    turnSawUsage = false
    const durationMs = durationMsFrom(resultObj)
    const costUsd =
      asNumber(resultObj.total_cost_usd) ?? asNumber(resultObj.cost_usd)

    taps.push(
      makeTap(
        isError ? 'turn.failed' : 'turn.completed',
        at,
        {
          ...(statusLower ? { stopReason: statusLower } : {}),
          ...(durationMs !== undefined ? { durationMs } : {}),
          ...(costUsd !== undefined ? { costUsd } : {}),
        },
        { turnId }
      )
    )

    return { terminal: rawLine, ...reported }
  }

  const handleAgyErrorLine = (line: string): ParsedLine => {
    const at = toSeconds(options.now ? options.now() : Date.now())
    const rest = line.trim().slice(AGY_ERROR_PREFIX.length).trim()
    const payload = parseJsonObject(rest)
    const lineSessionId = payload ? extractConversationId(payload) : undefined
    let learnedSessionId: string | undefined
    if (lineSessionId && lineSessionId !== nativeSessionId) {
      nativeSessionId = lineSessionId
      learnedSessionId = lineSessionId
    }
    const errorText =
      (payload
        ? (asString(payload.short_error) ??
          asString(payload.message) ??
          asString(payload.error))
        : undefined) ?? rest
    const taps: ParsedTapEvent[] = []
    if (RESOURCE_EXHAUSTED_PATTERN.test(errorText)) {
      const resetsAt = parseQuotaReset(errorText, at)
      taps.push(
        makeTap(
          'quota.exhausted',
          at,
          resetsAt !== null ? { resetsAt } : {},
          { turnId: currentTurnId() }
        )
      )
    }
    return {
      taps,
      hooks: [],
      ...(learnedSessionId ? { nativeSessionId: learnedSessionId } : {}),
      terminal: line,
    }
  }

  return {
    push(line: string): ParsedLine {
      if (line.trim().startsWith(AGY_ERROR_PREFIX)) {
        return handleAgyErrorLine(line)
      }

      const obj = parseJsonObject(line)
      if (!obj) return { taps: [], hooks: [] }

      const lineSessionId = extractConversationId(obj)
      let learnedSessionId: string | undefined
      if (lineSessionId && lineSessionId !== nativeSessionId) {
        nativeSessionId = lineSessionId
        learnedSessionId = lineSessionId
      }

      const eventName = asString(obj.event)
      if (!eventName || !KNOWN_AGY_EVENTS.has(eventName)) {
        return {
          taps: [],
          hooks: [],
          ...(learnedSessionId ? { nativeSessionId: learnedSessionId } : {}),
          unknown: true,
        }
      }

      const at = resolveAt(obj, options.now)
      const taps: ParsedTapEvent[] = []
      const hooks: HookEvent[] = []
      let result: Pick<ParsedLine, 'terminal' | 'usage' | 'harnessTotalTokens'> =
        {}

      switch (eventName) {
        case 'init':
          handleInit(obj, at, taps, hooks)
          break
        case 'step_update': {
          const usage = handleStepUpdate(obj, at, taps, hooks)
          if (usage) result = { usage }
          break
        }
        case 'result':
          result = handleResult(obj, at, line, taps)
          break
      }

      return {
        taps,
        hooks,
        ...(learnedSessionId ? { nativeSessionId: learnedSessionId } : {}),
        ...result,
      }
    },
  }
}
