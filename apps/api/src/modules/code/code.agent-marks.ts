import {
  EXTERNAL_WORKER_LABELS,
  type ExternalWorkerHarness,
} from '@876/projects/contracts'
import { z } from 'zod'
import {
  MAX_REFERENCES_PER_OBJECT,
  stripNonLinkingText,
} from '../development-links/magic-words.js'

/**
 * What a pull request body or commit message says about who did the work. Read
 * when the event arrives: the text itself is never queued or stored, only the
 * line that names the agent and the keys of an `Issues:` line.
 */

/** `cloud-agent` is what 876 says when nothing names a product. */
const MARKED_AGENTS = ['codex-cloud', 'claude-duet', 'grok-bot'] as const

export const agentMarkSchema = z.object({
  agent: z.enum(MARKED_AGENTS),
  evidence: z.string().max(200),
})
export type AgentMark = z.infer<typeof agentMarkSchema>

export const bodyFactsSchema = z.object({
  mark: agentMarkSchema.nullable(),
  issueKeys: z.array(z.string()).max(MAX_REFERENCES_PER_OBJECT),
})
export type BodyFacts = z.infer<typeof bodyFactsSchema>

const PRODUCTS = MARKED_AGENTS.map((agent) => ({
  agent,
  // The product's name or its key, at the start of what is attributed.
  pattern: new RegExp(
    `^[\\[*_]*${EXTERNAL_WORKER_LABELS[agent satisfies ExternalWorkerHarness].replace(' ', '[ -]')}(?![A-Za-z0-9])`,
    'i'
  ),
}))

/** A line that says who made something; prose that only mentions one does not. */
const ATTRIBUTION =
  /^\s*(?:[-*]\s+)?(?:🤖\s*)?(?:(?:co-authored-by|generated-by|assisted-by|agent)\s*:|(?:generated|created|made|written|authored|opened)\s+(?:with|by|in)(?![A-Za-z])\s*:?)\s*(.+)$/iu

/** A Codex cloud task link standing on its own line. */
const CODEX_TASK =
  /^\s*(?:[-*]\s+)?(?:\[[^\]]*\]\(https:\/\/chatgpt\.com\/codex\/[^)\s]+\)|https:\/\/chatgpt\.com\/codex\/\S+)\s*$/i

function markOfLine(line: string): AgentMark | null {
  const evidence = line.trim().slice(0, 200)
  if (CODEX_TASK.test(line)) return { agent: 'codex-cloud', evidence }
  const named = ATTRIBUTION.exec(line)?.[1]
  const product = named
    ? PRODUCTS.find(({ pattern }) => pattern.test(named))
    : undefined
  return product ? { agent: product.agent, evidence } : null
}

function firstMark(lines: readonly string[]): AgentMark | null {
  for (const line of lines) {
    const mark = markOfLine(line)
    if (mark) return mark
  }
  return null
}

/** Only the trailer block, the last paragraph after the subject, counts. */
export function commitAgentMark(
  message: string | null | undefined
): AgentMark | null {
  const paragraphs = (message ?? '').trim().split(/\r?\n\s*\r?\n/)
  return paragraphs.length > 1
    ? firstMark(paragraphs.at(-1)!.split(/\r?\n/))
    : null
}

const ISSUES_LINE = /^\s*(?:[-*]\s+)?(?:\*\*)?issues(?:\*\*)?\s*:(.+)$/i
const ISSUE_KEY = /\b[A-Za-z][A-Za-z0-9]{1,15}-[1-9][0-9]{0,9}\b/g

export function readBodyFacts(body: string | null | undefined): BodyFacts {
  const lines = stripNonLinkingText(body ?? '').split('\n')
  const keys = lines.flatMap(
    (line) => ISSUES_LINE.exec(line)?.[1]?.match(ISSUE_KEY) ?? []
  )
  return {
    mark: firstMark(lines),
    issueKeys: [...new Set(keys.map((key) => key.toUpperCase()))].slice(
      0,
      MAX_REFERENCES_PER_OBJECT
    ),
  }
}
