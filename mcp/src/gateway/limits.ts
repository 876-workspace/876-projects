import type { CallToolResult } from '@modelcontextprotocol/server'

/** Longest answer in characters, for the text and for the data each (D01). */
export const ANSWER_LIMITS = {
  context: 10_000,
  contextUnchangedFleet: 6_000,
  session: 1_000,
  recordSummary: 6_000,
  listOfTen: 4_000,
  describeAll: 6_000,
  error: 600,
} as const

/** Text characters and structured-data characters in one tool answer. */
export function answerSize(result: CallToolResult): {
  text: number
  data: number
} {
  const text = (result.content ?? []).reduce(
    (sum, block) => (block.type === 'text' ? sum + block.text.length : sum),
    0
  )
  const data =
    result.structuredContent == null
      ? 0
      : (JSON.stringify(result.structuredContent)?.length ?? 0)
  return { text, data }
}
