import { sanitizeActivityText } from '../agent-activity.js'
import {
  isToolKind,
  type RuntimeEventIngest,
  type RuntimeEventKind,
  type RuntimeEventSource,
} from './envelope.js'

export const TAP_LEVELS = ['off', 'lifecycle', 'tool-metadata'] as const
export type TapLevel = (typeof TAP_LEVELS)[number]
export const DEFAULT_TAP_LEVEL: TapLevel = 'tool-metadata'

export const END_CLASSES = [
  'ok',
  'quota',
  'auth',
  'oom',
  'killed',
  'crash',
] as const
export type EndClass = (typeof END_CLASSES)[number]

export type TapProvenance = 'stream' | 'transcript' | 'hook' | 'process'

export interface TapAttributes {
  model?: string
  toolName?: string
  /** Activity kind of the tool, from deriveToolActivity: reading | editing | running | searching | delegating | waiting | thinking. */
  commandCategory?: string
  /** Repo-relative paths; at most 20, each at most 200 characters. */
  filePaths?: string[]
  status?: 'completed' | 'failed' | 'cancelled'
  tokensIn?: number
  tokensOut?: number
  tokensCached?: number
  costUsd?: number
  durationMs?: number
  /** Sub-agent type. */
  role?: string
  /** Sub-agent description; sanitized, at most 200 characters. */
  title?: string
  stopReason?: string
  endClass?: EndClass
  /** Unix seconds; only on quota.exhausted. */
  resetsAt?: number
}

export interface TapEvent {
  kind: RuntimeEventKind
  /** Unix seconds. */
  at: number
  nativeSessionId: string
  /** Harness sub-agent key; absent for the main agent. */
  nativeAgentId?: string
  turnId?: string
  /** Native tool-use or item id; pairs a start with its end. */
  itemId?: string
  provenance: TapProvenance
  /** Unique within the session and stable when the same bytes are read again, e.g. `${lineOffset}:${index}`. */
  sourceKey: string
  attrs: TapAttributes
}

export interface TapIngestContext {
  organizationId: string
  credentialId: string
  projectId: string | null
  harnessKey: string
  harnessVersion: string | null
}

const MAX_FILE_PATHS = 20
const MAX_FILE_PATH_CHARS = 200
const MAX_TITLE_CHARS = 200

function isSafeRelativePath(entry: unknown): entry is string {
  if (typeof entry !== 'string' || entry.length === 0) return false
  if (entry.length > MAX_FILE_PATH_CHARS) return false
  if (entry.startsWith('/') || entry.startsWith('\\')) return false
  if (/^[A-Za-z]:/.test(entry)) return false
  return !entry.split(/[\\/]/).includes('..')
}

function sanitizeFilePaths(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const kept: string[] = []
  for (const entry of value) {
    if (!isSafeRelativePath(entry)) continue
    kept.push(entry)
    if (kept.length >= MAX_FILE_PATHS) break
  }
  return kept
}

/** Returns the event reduced to what the level allows, or null when nothing may be sent. */
export function filterForLevel(
  event: TapEvent,
  level: TapLevel
): TapEvent | null {
  if (level === 'off') return null
  if (level === 'lifecycle' && isToolKind(event.kind)) return null

  const nextAttrs: TapAttributes = {}
  for (const [key, value] of Object.entries(event.attrs)) {
    if (value === undefined) continue
    if (
      level === 'lifecycle' &&
      (key === 'toolName' || key === 'commandCategory' || key === 'filePaths')
    ) {
      continue
    }
    if (key === 'title') {
      const sanitized = sanitizeActivityText(value, MAX_TITLE_CHARS)
      if (sanitized !== null) nextAttrs.title = sanitized
      continue
    }
    if (key === 'filePaths') {
      const filteredPaths = sanitizeFilePaths(value)
      if (filteredPaths.length > 0) nextAttrs.filePaths = filteredPaths
      continue
    }
    ;(nextAttrs as Record<string, unknown>)[key] = value
  }

  return {
    ...event,
    attrs: nextAttrs,
  }
}

function ingestSourceFor(provenance: TapProvenance): RuntimeEventSource {
  if (provenance === 'process') return 'process'
  if (provenance === 'hook') return 'hook'
  return 'native-log'
}

/** Maps to the existing ingest shape. sourceEventId = `${nativeSessionId}:${sourceKey}`; source = 'process' for provenance 'process', 'hook' for 'hook', else 'native-log'; safeAttributes = attrs plus { provenance, nativeAgentId? }. */
export function toRuntimeIngest(
  event: TapEvent,
  ctx: TapIngestContext
): RuntimeEventIngest {
  const safeAttributes: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(event.attrs)) {
    if (value === undefined) continue
    safeAttributes[key] = Array.isArray(value) ? [...value] : value
  }
  safeAttributes.provenance = event.provenance
  if (event.nativeAgentId !== undefined) {
    safeAttributes.nativeAgentId = event.nativeAgentId
  }

  return {
    sourceEventId: `${event.nativeSessionId}:${event.sourceKey}`,
    credentialId: ctx.credentialId,
    occurredAt: Math.floor(event.at),
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    externalSessionId: event.nativeSessionId,
    harnessKey: ctx.harnessKey,
    harnessVersion: ctx.harnessVersion,
    source: ingestSourceFor(event.provenance),
    kind: event.kind,
    turnId: event.turnId ?? null,
    nativeItemId: event.itemId ?? null,
    safeAttributes,
  }
}
