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

const KNOWN_CODEX_TYPES = new Set([
  'thread.started',
  'turn.started',
  'turn.completed',
  'turn.failed',
  'item.started',
  'item.updated',
  'item.completed',
  'error',
])

const USAGE_LIMIT_PATTERN = /usage limit/i

interface OpenCodexItem {
  kind: 'tool' | 'collab'
  toolName: string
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

function extractChangePaths(
  resolvedCwd: string,
  changes: unknown[]
): { filePaths: string[]; firstRawPath?: string } {
  const seen = new Set<string>()
  const filePaths: string[] = []
  let firstRawPath: string | undefined

  for (const entry of changes) {
    const rawPath = asString(asRecord(entry)?.path)
    if (!rawPath) continue
    if (!firstRawPath) firstRawPath = rawPath
    const clean = sanitizeTapPath(resolvedCwd, rawPath)
    if (clean.length > 0 && !seen.has(clean)) {
      seen.add(clean)
      filePaths.push(clean)
    }
  }

  return { filePaths, firstRawPath }
}

function resolveMcpToolName(item: Record<string, unknown>): string {
  const server = asString(item.server)
  const tool = asString(item.tool)
  if (server && tool) return `${server}.${tool}`
  return tool ?? server ?? 'mcp'
}

function inferToolName(item: Record<string, unknown>): string | undefined {
  const itemType = asString(item.type)
  if (itemType === 'command_execution') return 'shell'
  if (itemType === 'file_change') return 'apply_patch'
  if (itemType === 'mcp_tool_call') return resolveMcpToolName(item)
  return undefined
}

/** `codex exec` items carry only `completed`, so the first open one is current. */
function mapTodoItems(
  items: unknown[]
): { step: string; status: string }[] {
  const plan: { step: string; status: string }[] = []
  let hasStatus = false
  for (const raw of items) {
    const entry = asRecord(raw)
    if (!entry) continue
    const step =
      asString(entry.text) ??
      asString(entry.step) ??
      asString(entry.content) ??
      asString(entry.title)
    if (!step) continue
    const status =
      entry.completed === true
        ? 'completed'
        : (asString(entry.status) ?? 'pending')
    if (asString(entry.status)) hasStatus = true
    plan.push({ step, status })
  }
  const open = hasStatus
    ? undefined
    : plan.find((item) => item.status !== 'completed')
  if (open) open.status = 'in_progress'
  return plan
}

/**
 * Creates a line-by-line parser for Codex `exec --json` NDJSON output.
 * Extracts privacy-safe runtime tap events and local daemon hook events while
 * discarding agent message and reasoning text.
 */
export function createCodexStreamParser(
  options: StreamParserOptions
): StreamParser {
  const resolvedCwd = resolve(options.cwd)
  let nativeSessionId = options.nativeSessionId
  const openItems = new Map<string, OpenCodexItem>()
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

  const emitTodoHook = (
    item: Record<string, unknown>,
    itemId: string | undefined,
    hooks: HookEvent[]
  ): void => {
    const items = Array.isArray(item.items) ? item.items : []
    hooks.push({
      kind: 'tool',
      nativeId: nativeSessionId ?? '',
      toolName: 'update_plan',
      toolInput: { plan: mapTodoItems(items) },
      toolResponse: undefined,
      ...(itemId ? { toolUseId: itemId } : {}),
    })
  }

  const handleItemStarted = (
    item: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const itemType = asString(item.type)
    if (itemType === 'reasoning' || itemType === 'agent_message') return

    const itemId = asString(item.id)
    const sessionId = nativeSessionId ?? ''
    const turnId = currentTurnId()

    if (itemType === 'todo_list') {
      emitTodoHook(item, itemId, hooks)
      return
    }
    if (!itemId) return

    if (itemType === 'command_execution') {
      const command = asString(item.command) ?? ''
      const activity = deriveToolActivity('Bash', { command })
      openItems.set(itemId, { kind: 'tool', toolName: 'shell' })
      taps.push(
        makeTap(
          'tool.started',
          at,
          {
            toolName: 'shell',
            ...(activity ? { commandCategory: activity.kind } : {}),
          },
          { turnId, itemId }
        )
      )
      hooks.push({
        kind: 'tool',
        nativeId: sessionId,
        toolName: 'Bash',
        toolInput: { command },
        toolResponse: undefined,
        toolUseId: itemId,
      })
      return
    }

    if (itemType === 'file_change') {
      const changes = Array.isArray(item.changes) ? item.changes : []
      const { filePaths, firstRawPath } = extractChangePaths(
        resolvedCwd,
        changes
      )
      const activity = deriveToolActivity(
        'apply_patch',
        firstRawPath ? { path: firstRawPath } : {}
      )
      openItems.set(itemId, { kind: 'tool', toolName: 'apply_patch' })
      taps.push(
        makeTap(
          'tool.started',
          at,
          {
            toolName: 'apply_patch',
            ...(activity ? { commandCategory: activity.kind } : {}),
            ...(filePaths.length > 0 ? { filePaths } : {}),
          },
          { turnId, itemId }
        )
      )
      hooks.push({
        kind: 'tool',
        nativeId: sessionId,
        toolName: 'apply_patch',
        toolInput: firstRawPath ? { path: firstRawPath } : {},
        toolResponse: undefined,
        toolUseId: itemId,
      })
      return
    }

    if (itemType === 'mcp_tool_call') {
      const toolName = resolveMcpToolName(item)
      openItems.set(itemId, { kind: 'tool', toolName })
      taps.push(makeTap('tool.started', at, { toolName }, { turnId, itemId }))
      return
    }

    if (itemType === 'collab_tool_call') {
      openItems.set(itemId, {
        kind: 'collab',
        toolName: asString(item.tool) ?? 'collab',
      })
      taps.push(
        makeTap('subagent.started', at, {}, { nativeAgentId: itemId, turnId })
      )
    }
  }

  const handleItemCompleted = (
    item: Record<string, unknown>,
    at: number,
    taps: ParsedTapEvent[],
    hooks: HookEvent[]
  ): void => {
    const itemType = asString(item.type)
    if (itemType === 'reasoning' || itemType === 'agent_message') return

    const itemId = asString(item.id)
    if (itemType === 'todo_list') {
      emitTodoHook(item, itemId, hooks)
      return
    }
    if (!itemId) return

    const open = openItems.get(itemId)
    if (open) openItems.delete(itemId)
    const turnId = currentTurnId()
    const exitCode = asNumber(item.exit_code)
    const isFailed =
      item.status === 'failed' ||
      (exitCode !== undefined && exitCode !== 0) ||
      (item.error !== undefined && item.error !== null)
    const status = isFailed ? 'failed' : 'completed'

    if (itemType === 'collab_tool_call' || open?.kind === 'collab') {
      taps.push(
        makeTap(
          'subagent.completed',
          at,
          { status },
          { nativeAgentId: itemId, turnId }
        )
      )
      return
    }

    const toolName = open?.toolName ?? inferToolName(item)
    if (!toolName && !open) return
    taps.push(
      makeTap(
        isFailed ? 'tool.failed' : 'tool.completed',
        at,
        {
          ...(toolName ? { toolName } : {}),
          status,
        },
        { turnId, itemId }
      )
    )
  }

  return {
    push(line: string): ParsedLine {
      const obj = parseJsonObject(line)
      if (!obj) return { taps: [], hooks: [] }

      const type = asString(obj.type)
      if (!type || !KNOWN_CODEX_TYPES.has(type)) {
        return { taps: [], hooks: [], unknown: true }
      }

      const at = toSeconds(options.now ? options.now() : Date.now())
      const taps: ParsedTapEvent[] = []
      const hooks: HookEvent[] = []
      let learnedSessionId: string | undefined
      let terminal: string | undefined

      switch (type) {
        case 'thread.started': {
          const threadId = asString(obj.thread_id)
          if (threadId && threadId !== nativeSessionId) {
            nativeSessionId = threadId
            learnedSessionId = threadId
          }
          taps.push(makeTap('session.started', at, {}))
          if (nativeSessionId) {
            hooks.push({ kind: 'session-start', nativeId: nativeSessionId })
          }
          break
        }
        case 'turn.started': {
          turnActive = true
          turnCount += 1
          taps.push(
            makeTap('turn.started', at, {}, { turnId: currentTurnId() })
          )
          break
        }
        case 'item.started': {
          const item = asRecord(obj.item)
          if (item) handleItemStarted(item, at, taps, hooks)
          break
        }
        case 'item.updated': {
          const item = asRecord(obj.item)
          if (item && asString(item.type) === 'todo_list') {
            emitTodoHook(item, asString(item.id), hooks)
          }
          break
        }
        case 'item.completed': {
          const item = asRecord(obj.item)
          if (item) handleItemCompleted(item, at, taps, hooks)
          break
        }
        case 'turn.completed': {
          const turnId = currentTurnId()
          turnActive = false
          const usage = asRecord(obj.usage)
          if (usage) {
            const tokensIn = asNumber(usage.input_tokens)
            const tokensOut = asNumber(usage.output_tokens)
            const tokensCached = asNumber(usage.cached_input_tokens)
            taps.push(
              makeTap(
                'model.completed',
                at,
                {
                  ...(tokensIn !== undefined ? { tokensIn } : {}),
                  ...(tokensOut !== undefined ? { tokensOut } : {}),
                  ...(tokensCached !== undefined ? { tokensCached } : {}),
                },
                { turnId }
              )
            )
          }
          taps.push(makeTap('turn.completed', at, {}, { turnId }))
          break
        }
        case 'turn.failed': {
          const turnId = currentTurnId()
          turnActive = false
          taps.push(makeTap('turn.failed', at, {}, { turnId }))
          terminal = line
          break
        }
        case 'error': {
          const message = asString(obj.message) ?? ''
          if (USAGE_LIMIT_PATTERN.test(message)) {
            taps.push(
              makeTap('quota.exhausted', at, {}, { turnId: currentTurnId() })
            )
          }
          terminal = line
          break
        }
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
