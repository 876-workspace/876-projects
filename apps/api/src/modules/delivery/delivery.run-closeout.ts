import type { CleanupReceiptStep } from '@876/projects'
import { advanceForDeliverySafely, resolveIssue } from '../issues/index.js'
import { closeRunsForIssuesSafely } from './delivery.run-auto-close.js'
import * as repository from './delivery.run-closeout.repository.js'
import { cascadeGoalStatusForIssueSafely } from './delivery.status-cascade.js'

const ISSUE_KEY_PATTERN = /\b[A-Z][A-Z0-9]+-\d+\b/g

// The short words are whole words, so "Next.js" or "to document" do not match.
const NOT_DELIVERED_PATTERN =
  /remaining|defer|follow[- ]?up|related|out of scope|not done|not included|\blater\b|\bnext\b(?!\.js)|\bto ?dos?\b|blocked|see also|parked|split out/i

// Words that point at another Issue (parent, dependency, reference).
const REFERENCE_WORDS =
  '(?:parent|part of|depends on|refs?|related|see|blocked by)\\b'
const REFERENCE_PATTERN = new RegExp(`\\b${REFERENCE_WORDS}`, 'i')
// A heading or label is a reference only when it starts with one of the words.
const REFERENCE_LABEL_PATTERN = new RegExp(`^\\W*${REFERENCE_WORDS}`, 'i')
// Where the effect of a reference word ends: a sentence end, or a closing verb
// directly followed by a key.
const REFERENCE_END_PATTERN =
  /(?<!\b(?:e\.g|i\.e))[.;!?](?=\s|$)|(?=\b(?:[Cc]loses|[Ff]ixes|[Rr]esolves|[Dd]elivers|[Ii]mplements|[Cc]ompletes):?\s+[A-Z][A-Z0-9]+-\d)/

const HEADING_PATTERN = /^\s{0,3}(#{1,6})\s+(.*)$/
const LABEL_PATTERN =
  /^\s*(?:[-*+]\s+)?(?:\*\*([^*]+)\*\*|__([^_]+)__|([^:]{1,60}):)/
const LIST_OR_INDENTED_PATTERN = /^(?:\s+\S|(?:[-*+]|\d+[.)])\s)/
const FENCE_PATTERN = /^\s*(?:[-*+]\s+)?(`{3,}(?=[^`]*$)|~{3,})(.*)$/

function keysIn(text: string): string[] {
  return text.match(ISSUE_KEY_PATTERN) ?? []
}

/** Drops fenced code and block quotes, including lazy quote continuations. */
function stripBlocks(text: string): string {
  let fence: string | null = null
  let quoted = false
  return text
    .split(/\r?\n/)
    .map((line) => {
      const marker = FENCE_PATTERN.exec(line)
      if (fence !== null) {
        if (marker?.[1]?.startsWith(fence) && marker[2]?.trim() === '')
          fence = null
        return ''
      }
      if (marker) {
        fence = marker[1] ?? null
        quoted = false
        return ''
      }
      if (/^\s*(?:[-*+]\s+)?>/.test(line)) quoted = true
      else if (line.trim() === '' || /^\s*(?:#|[-*+]\s)/.test(line))
        quoted = false
      return quoted ? '' : line
    })
    .join('\n')
}

/** Removes what only mentions a key: code, quotes and URLs. */
function stripMentions(text: string): string {
  return (
    stripBlocks(text)
      // Inline code and quoted text may wrap, but not across a blank line.
      .replace(/(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/g, ' ')
      .replace(/(?<!\w)"(?=\S)(?:(?!\n[ \t]*\n)[^"])*?(?<=\S)"(?!\w)/g, ' ')
      .replace(/“(?:(?!\n[ \t]*\n)[^”])*”/g, ' ')
      .replace(/(?<!\w)['‘](?=\S)[^'’\n]*?(?<=\S)['’](?!\w)/g, ' ')
      .replace(/(?:\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.)[^\s)\]>]+/gi, ' ')
      // Relative link targets.
      .replace(/\]\([^)\s]*\)/g, ']')
  )
}

/**
 * Splits a line into the text before any reference word and the text a
 * reference word governs. `carried` continues a reference from the line above;
 * `open` says this line's reference continues onto the next one.
 */
function splitReferences(line: string, carried: boolean) {
  let plain = ''
  let referenced = ''
  let open = false
  line.split(REFERENCE_END_PATTERN).forEach((part, index) => {
    if (part.trim() === '') return
    const at =
      carried && index === 0 ? 0 : (REFERENCE_PATTERN.exec(part)?.index ?? -1)
    const tail = at < 0 ? '' : part.slice(at)
    plain += ` ${at < 0 ? part : part.slice(0, at)}`
    referenced += ` ${tail}`
    // Open when no key has followed yet, or the key list is unfinished.
    open =
      at >= 0 &&
      (keysIn(tail).length === 0 || /(?:,|&|\band)\s*$/.test(tail)) &&
      !/[.;!?]\s*$/.test(line)
  })
  return { plain, referenced, open }
}

function excludesSection(label: string): boolean {
  return (
    NOT_DELIVERED_PATTERN.test(label) || REFERENCE_LABEL_PATTERN.test(label)
  )
}

/**
 * Splits the Issue keys of a pull request into those it delivers and those it
 * names as not delivered (remaining, deferred, follow-up, ...) or only refers to
 * (parent, part of, depends on, ...). A key is not delivered when its heading,
 * its own line or the label opening its paragraph or list says so, or when it
 * follows a reference word. Title keys count as delivered unless they follow a
 * reference word, and a key that also appears in a delivered place stays
 * delivered. Keys in code, quotes and URLs are ignored.
 */
export function classifyIssueKeys(
  title: string | null | undefined,
  body: string | null | undefined
): { delivered: string[]; notDelivered: string[] } {
  const delivered = new Set<string>()
  const excluded = new Set<string>()
  const add = (set: Set<string>, text: string) => {
    for (const key of keysIn(text)) set.add(key)
  }
  const titleParts = splitReferences(stripMentions(title ?? ''), false)
  add(delivered, titleParts.plain)
  add(excluded, titleParts.referenced)

  // Level of the outermost open heading that excludes its section.
  let excludedLevel: number | null = null
  let paragraphExcluded = false
  let inParagraph = false
  // Set by an excluding label ending in a colon, for the list that follows it.
  let listExcluded = false
  let carried = false
  for (const line of stripMentions(body ?? '').split('\n')) {
    const heading = HEADING_PATTERN.exec(line)
    if (heading) {
      const level = (heading[1] ?? '').length
      if (excludedLevel !== null && level <= excludedLevel) excludedLevel = null
      if (excludesSection(heading[2] ?? '')) excludedLevel ??= level
      paragraphExcluded = false
      inParagraph = false
      listExcluded = false
      carried = false
    }
    if (line.trim() === '') {
      inParagraph = false
      paragraphExcluded = false
      continue
    }
    if (!heading && !inParagraph) {
      inParagraph = true
      const label = LABEL_PATTERN.exec(line)
      paragraphExcluded = excludesSection(
        label ? (label[1] ?? label[2] ?? label[3] ?? '') : ''
      )
    }
    if (!LIST_OR_INDENTED_PATTERN.test(line)) listExcluded = false
    const out =
      excludedLevel !== null ||
      paragraphExcluded ||
      listExcluded ||
      NOT_DELIVERED_PATTERN.test(line)
    const { plain, referenced, open } = splitReferences(line, carried)
    add(out ? excluded : delivered, plain)
    add(excluded, referenced)
    carried = !heading && open
    if (
      /:[\s*_]*$/.test(line) &&
      (NOT_DELIVERED_PATTERN.test(line) || REFERENCE_PATTERN.test(line))
    )
      listExcluded = true
  }
  return {
    delivered: [...delivered],
    notDelivered: [...excluded].filter((key) => !delivered.has(key)),
  }
}

type CloseTarget = { label: string; goalId: string | null }

export type CloseDeliveredIssuesParams = {
  organizationId: string
  tenantId: string
  runId: string
  runIssueId: string
  prTitle?: string | null
  prBody?: string | null
  /** Who confirmed the merge, recorded in the step detail. */
  mergeSource: string
  dryRun: boolean
}

/**
 * The Issues a merged pull request closes: the Run's Issue and every Issue key
 * the pull request delivers. A Plan phase Issue it does not name stays open.
 */
async function resolveDeliveredIssues(params: CloseDeliveredIssuesParams) {
  const targets = new Map<string, CloseTarget>()
  const unresolved: string[] = []
  const classified = classifyIssueKeys(params.prTitle, params.prBody)
  const runIssue = await resolveIssue(params.tenantId, params.runIssueId)
  targets.set(params.runIssueId, {
    label: runIssue?.identifier ?? params.runIssueId,
    goalId: runIssue?.goalId ?? null,
  })
  for (const key of classified.delivered) {
    const issue = await resolveIssue(params.tenantId, key)
    if (!issue || issue.deletedAt !== null) {
      unresolved.push(key)
      continue
    }
    targets.set(issue.id, {
      label: issue.identifier,
      goalId: issue.goalId ?? null,
    })
  }
  // The Run's Issue closes even when named as not delivered; do not report it
  // as left open.
  const closing = new Set([...targets.values()].map((target) => target.label))
  const leftOpen = classified.notDelivered.filter((key) => !closing.has(key))
  return { targets, unresolved, leftOpen }
}

function leftOpenNote(keys: readonly string[]): string {
  return keys.length > 0
    ? ` Left open (named as not delivered): ${keys.join(', ')}.`
    : ''
}

function listed(labels: readonly string[]): string {
  return labels.length > 0 ? labels.join(', ') : 'none'
}

/**
 * Moves every delivered Issue to Done (forward only, Canceled untouched) and
 * completes each Goal that has no open Issue left. Returns the `issues` and
 * `goals` finalize steps.
 */
export async function closeDeliveredIssues(
  params: CloseDeliveredIssuesParams
): Promise<CleanupReceiptStep[]> {
  const { targets, unresolved, leftOpen } = await resolveDeliveredIssues(params)
  const entries = [...targets]
  const merged = `Merge confirmed by ${params.mergeSource}.`

  if (params.dryRun) {
    return [
      {
        name: 'issues',
        status: 'skipped',
        detail: `${merged} Dry run: would close ${listed(entries.map(([, t]) => t.label))}; unresolved: ${listed(unresolved)}.${leftOpenNote(leftOpen)}`,
      },
      {
        name: 'goals',
        status: 'skipped',
        detail: 'Dry run: no Goal evaluated.',
      },
    ]
  }

  const results = await advanceForDeliverySafely(
    params.organizationId,
    entries.map(([issueId]) => issueId),
    'done',
    { type: 'system', id: 'run-finalize' }
  )
  // The Run being finalized is completed by finalize itself, after this.
  await closeRunsForIssuesSafely(
    params.organizationId,
    entries.flatMap(([issueId], index) =>
      results[index]?.moved ? [issueId] : []
    ),
    [params.runId]
  )
  const moved: string[] = []
  const alreadyClosed: string[] = []
  const failed: string[] = []
  // One Issue per Goal is enough to re-evaluate it.
  const goalIssues = new Map<string, { issueId: string; goalId: string }>()
  entries.forEach(([issueId, target], index) => {
    const result = results[index]
    if (result?.moved) moved.push(target.label)
    else if (result?.reason === 'not-forward') alreadyClosed.push(target.label)
    else {
      if (result?.reason === 'not-found') unresolved.push(target.label)
      else failed.push(target.label)
      return
    }
    // Closed Issues are re-evaluated too, so a repeat run repairs a Goal that
    // an earlier cascade left open.
    if (target.goalId)
      goalIssues.set(target.goalId, { issueId, goalId: target.goalId })
  })

  const completed: string[] = []
  const alreadyCompleted: string[] = []
  const stillOpen: string[] = []
  const goalFailures: string[] = []
  const labels = new Map(
    (
      await repository.listGoalLabels(params.tenantId, [...goalIssues.keys()])
    ).map((goal) => [goal.id, goal.key])
  )
  for (const { issueId, goalId } of goalIssues.values()) {
    const cascade = await cascadeGoalStatusForIssueSafely(
      params.tenantId,
      issueId,
      { organizationId: params.organizationId, allowReopen: false }
    )
    const label = labels.get(goalId) ?? goalId
    if (!cascade) goalFailures.push(label)
    else if (cascade.updated && cascade.nextStatus === 'completed')
      completed.push(label)
    else if (cascade.nextStatus === 'completed') alreadyCompleted.push(label)
    else stillOpen.push(label)
  }

  return [
    {
      name: 'issues',
      status: failed.length > 0 ? 'failed' : 'done',
      detail: `${merged} Moved to Done: ${listed(moved)}; already closed: ${listed(alreadyClosed)}; unresolved: ${listed(unresolved)}${failed.length > 0 ? `; could not close: ${failed.join(', ')} (close by hand)` : ''}.${leftOpenNote(leftOpen)}`,
    },
    {
      name: 'goals',
      status:
        goalFailures.length > 0
          ? 'failed'
          : goalIssues.size > 0
            ? 'done'
            : 'skipped',
      detail:
        goalIssues.size > 0
          ? `Completed: ${listed(completed)}; already completed: ${listed(alreadyCompleted)}; still open: ${listed(stillOpen)}${goalFailures.length > 0 ? `; could not evaluate: ${goalFailures.join(', ')} (close by hand)` : ''}.`
          : 'No Goal on the delivered Issues.',
    },
  ]
}
