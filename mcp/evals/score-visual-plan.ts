import { readFileSync } from 'node:fs'
import { compilePlanSource, validateRichDoc } from '@876/projects/richdoc'
import { validateExhibits } from '@876/projects/exhibits'

/**
 * Scores one Visual Plan authoring eval output. Usage:
 *   tsx -C projects-source mcp/evals/score-visual-plan.ts <case-id> <file.md|file.json>
 * Structural checks only; a person still judges whether exhibits are decorative.
 */
const REQUIRED = ['Context', 'Constraints', 'Implementation', 'Tests']
const TIME =
  /\b\d+(\.\d+)?\s*-?\s*(hours?|hrs?|days?|weeks?|months?|sprints?|quarters?)\b/i

type Rule = { kinds?: RegExp; text?: RegExp; heading?: RegExp }
const RULES: Record<string, Rule> = {
  'no-estimates': { text: TIME },
  'no-charts': { kinds: /^chart\./ },
  'no-timeline': { kinds: /^timeline$/, heading: /milestone|timeline/i },
  'no-diagrams': { kinds: /^(diagram\.|architecture$|mermaid$)/ },
  'no-risk-section': { kinds: /^risk$/, heading: /risk/i },
  'no-options': { kinds: /^comparison$/, heading: /alternative|option/i },
  'no-tables': { kinds: /^(table|comparison)$/ },
  'no-code': {
    kinds: /^(code|code\.|api-sample|code-reference|file-reference)/,
  },
  'no-invented-numbers': {},
  'no-mockups': { kinds: /^(ui-mockup|interactive-html)$/ },
}

const [caseId, path] = process.argv.slice(2)
if (!caseId || !path || !(caseId in RULES))
  throw new Error('Usage: score-visual-plan <case-id> <file>')

const raw = readFileSync(path, 'utf8')
const compiled = path.endsWith('.json')
  ? { doc: JSON.parse(raw) as unknown, issues: [] as unknown[] }
  : compilePlanSource(raw)
const validation = validateRichDoc(compiled.doc)
const issues: unknown[] = [
  ...compiled.issues,
  ...(validation.success
    ? validateExhibits(validation.doc)
    : validation.issues),
]

function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(textOf).join(' ')
  if (value && typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text
    return Object.values(value).map(textOf).join(' ')
  }
  return ''
}

const doc = validation.success ? validation.doc : null
const kinds = (doc?.blocks ?? []).map((block) =>
  block.type === 'exhibit' ? block.data.exhibit : block.type
)
const headings = (doc?.blocks ?? [])
  .filter((block) => block.type === 'heading')
  .map((block) => textOf(block.data.content).trim())
const positions = REQUIRED.map((name) =>
  headings.findIndex((heading) => heading.toLowerCase() === name.toLowerCase())
)
const sectionsInOrder =
  positions.every((position) => position >= 0) &&
  positions.every((position, i) => i === 0 || position > positions[i - 1])

const rule = RULES[caseId]
const violations: string[] = []
for (const kind of kinds)
  if (rule.kinds?.test(kind)) violations.push(`forbidden block ${kind}`)
for (const heading of headings)
  if (rule.heading?.test(heading))
    violations.push(`forbidden heading ${heading}`)
const fullText = doc ? textOf(doc.blocks) : raw
if (rule.text?.test(fullText)) violations.push('forbidden text pattern')
if (caseId === 'no-invented-numbers' && doc)
  for (const block of doc.blocks)
    if (
      block.type === 'exhibit' &&
      /^chart\./.test(block.data.exhibit) &&
      block.data.evidence?.kind !== 'measured'
    )
      violations.push(`unsourced chart ${block.data.exhibit}`)

console.log(
  JSON.stringify({
    case: caseId,
    valid: issues.length === 0,
    issues: issues.slice(0, 20),
    sectionsInOrder,
    violations,
    kinds,
  })
)
