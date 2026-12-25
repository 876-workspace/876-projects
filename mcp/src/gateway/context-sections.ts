import type { CallToolResult } from '@modelcontextprotocol/server'

/** The sections projects_context can return, in output order. */
export const CONTEXT_SECTIONS = [
  'assignment',
  'project',
  'run',
  'guidance',
  'docs',
  'handoff',
] as const
export type ContextSection = (typeof CONTEXT_SECTIONS)[number]

/** Summary caps in characters (plan §3.1 and brief 02b). */
export const SECTION_CAPS: Record<ContextSection, number> = {
  assignment: 3000,
  project: 1200,
  run: 1200,
  guidance: 2000,
  docs: 1500,
  handoff: 1500,
}

export const HEADINGS: Record<ContextSection, string> = {
  assignment: 'Assignment',
  project: 'Project',
  run: 'Run',
  guidance: 'Guidance',
  docs: 'Docs',
  handoff: 'Handoff',
}

export const TRIMMED_SUFFIX = '… (view: "detail" or projects_read for more)'

/**
 * Cut text to the cap at a line boundary and end it with the trimmed marker.
 * A single first line longer than the cap is cut at the cap.
 */
export function trimToCap(text: string, cap: number): string {
  if (text.length <= cap) return text
  const room = cap - TRIMMED_SUFFIX.length
  const lines = text.split('\n')
  let kept = ''
  for (const line of lines) {
    const next = kept ? `${kept}\n${line}` : line
    if (next.length > room) break
    kept = next
  }
  if (!kept) kept = text.slice(0, Math.max(0, room))
  return `${kept}\n${TRIMMED_SUFFIX}`
}

/** Limit of the whole detail answer, as text and as structured content. */
export const DETAIL_MAX_CHARS = 40_000
/** The Brief's own text is never cut below this. */
export const BRIEF_MIN_CHARS = 25_000

export type Segment = {
  text: string
  /** Characters this segment keeps whatever the budget. */
  floor?: number
  /** The call that reads what a cut left out, given the text that was kept. */
  more: (kept: string) => string
}

function cutWithCall({ text, more }: Segment, cap: number): string {
  if (text.length <= cap) return text
  let kept = text.slice(0, Math.max(0, cap - more(text).length - 1))
  const lineEnd = kept.lastIndexOf('\n')
  if (lineEnd > kept.length / 2) kept = kept.slice(0, lineEnd)
  return `${kept}\n${more(kept)}`
}

/**
 * Fit segments into the budget. A segment with a floor is served first; the
 * others share what is left, short ones whole and long ones equally.
 */
export function fitSegments(
  segments: readonly Segment[],
  budget: number
): string[] {
  const caps = segments.map((segment) => segment.text.length)
  if (caps.reduce((sum, length) => sum + length, 0) > budget) {
    const floored = (segment: Segment) => segment.floor !== undefined
    const others = segments.reduce(
      (sum, segment) => sum + (floored(segment) ? 0 : segment.text.length),
      0
    )
    let remaining = budget
    segments.forEach((segment, index) => {
      if (!floored(segment)) return
      caps[index] = Math.min(
        segment.text.length,
        Math.max(segment.floor!, budget - others)
      )
      remaining -= caps[index]!
    })
    const shortestFirst = segments
      .map((segment, index) => ({ segment, index }))
      .filter(({ segment }) => !floored(segment))
      .sort((a, b) => a.segment.text.length - b.segment.text.length)
    shortestFirst.forEach(({ segment, index }, position) => {
      const share = Math.floor(remaining / (shortestFirst.length - position))
      caps[index] = Math.max(0, Math.min(segment.text.length, share))
      remaining -= caps[index]!
    })
  }
  return segments.map((segment, index) => cutWithCall(segment, caps[index]!))
}

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The first value stored under `key` in a nested structure. */
export function findKey(value: unknown, key: string): unknown {
  if (Array.isArray(value)) {
    for (const child of value) {
      const found = findKey(child, key)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!isObject(value)) return undefined
  if (key in value && value[key] != null) return value[key]
  for (const child of Object.values(value)) {
    const found = findKey(child, key)
    if (found !== undefined) return found
  }
  return undefined
}

export const stringAt = (
  value: unknown,
  path: string[]
): string | undefined => {
  let current: unknown = value
  for (const key of path) {
    if (!isObject(current)) return undefined
    current = current[key]
  }
  return typeof current === 'string' && current ? current : undefined
}

/** The text of the first content block of a result. */
export function resultText(result: CallToolResult): string {
  const first = (result.content ?? [])[0]
  return first && first.type === 'text' ? first.text : ''
}
