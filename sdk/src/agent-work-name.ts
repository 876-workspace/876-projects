/**
 * Descriptive names and one-line summaries for agent sessions. Pure, so the
 * server (which resolves stored titles) and the web adapter (which falls back
 * for older servers) share one owner. Nothing here alters stored data.
 */

// Excludes technical terms shaped like issue keys: "UTF-8 fix" is not "Fix".
export const ISSUE_KEY_PATTERN = String.raw`\b(?!(?:GPT|UTF|SHA|HTTP|HTTPS|TLS|SSL|ES|ISO|RFC|MD|IPV|OAUTH|MP|PDF|WCAG)-)[A-Z][A-Z0-9]*-\d+\b(?!\.\d)`
const KEY = String.raw`${ISSUE_KEY_PATTERN}(?!\.)`
const LEADING_KEYS = new RegExp(
  String.raw`^\s*(?:${KEY}\s*[,&+/]?\s*)+(?:[:\-–—·|]\s*)?`
)
const HARNESS = String.raw`codex(?:[ -]cli)?|claude(?:[ -]code)?|gemini(?:[ -]cli)?|agy|antigravity|opencode|cursor|copilot|(?:gpt|sonnet|opus|haiku|fable|gemini|glm|grok)[\w. -]*`
const TRAILING_NOTE = new RegExp(
  String.raw`\s*(?:\(\s*(?:${HARNESS})\s*\)|\[\s*(?:${HARNESS})\s*\]|[·|•]\s*(?:${KEY}|${HARNESS}))\s*$`,
  'i'
)
const HARNESS_ONLY =
  /^(codex(?:[ -]cli)?|claude(?:[ -]code)?|gemini(?:[ -]cli)?|agy|antigravity|opencode|cursor|copilot|cline|command[ -]code|muse)$/i
const GENERIC =
  /^(agent|agent session|.* session|orchestrator|general[- ]purpose|explore|worker|subagent|default|unknown|untitled work)$/i
const BOILERPLATE_SUMMARY = [
  /^auto-ended after\b/i,
  /^ended without server activity\b/i,
]

export const UNTITLED_WORK = 'Untitled work'

/** Collapses whitespace and strips line breaks. */
const squash = (value: string) => value.replace(/\s+/g, ' ').trim()

/**
 * Removes leading issue keys and trailing harness/model or key notes from a
 * stored title. Sentence-cases the first letter only when a key was stripped.
 */
export function cleanWorkName(raw: string | null | undefined): string {
  let name = squash(raw ?? '')
  const stripped = LEADING_KEYS.test(name)
  if (stripped) name = name.replace(LEADING_KEYS, '')
  for (let previous = ''; previous !== name;) {
    previous = name
    name = name.replace(TRAILING_NOTE, '').trim()
  }
  return stripped && name ? name.charAt(0).toUpperCase() + name.slice(1) : name
}

export interface WorkNameInput {
  /** Root or orchestrator: keeps the Run or issue title. */
  isRoot: boolean
  sessionTitle?: string | null
  runTitle?: string | null
  /** Title of the Issue the Run was opened for. */
  issueTitle?: string | null
  assignedIssueTitle?: string | null
  parentTitle?: string | null
  briefTitle?: string | null
  taskTitle?: string | null
  /** In-progress task. */
  currentTask?: string | null
  pendingTask?: string | null
  doneTask?: string | null
  role?: string | null
  /** Harness and model ids; a title equal to one is a placeholder. */
  reserved?: readonly (string | null | undefined)[]
}

/**
 * Ordered, de-duplicated candidate names. Workers: session title (unless
 * generic or the parent's/Run's/issue's title), Brief, Task, assigned Issue,
 * in-progress, pending, last-done task. Roots keep their session, Run or
 * Issue title first. Callers pick the first, or a later one to tell siblings
 * apart. Always ends with {@link UNTITLED_WORK}.
 */
export function workNameCandidates(input: WorkNameInput): string[] {
  const reserved = (input.reserved ?? [])
    .map((value) => value?.trim().toLowerCase())
    .filter(Boolean)
  const same = (a: string | null | undefined, b: string | null | undefined) => {
    const left = squash(a ?? '').toLowerCase()
    const right = squash(b ?? '').toLowerCase()
    return Boolean(left) && Boolean(right) && left === right
  }
  const sameCleaned = (a: string, b: string | null | undefined) =>
    same(a, b) || same(a, cleanWorkName(b))
  const usable = (raw: string | null | undefined, vsContext: boolean) => {
    const name = cleanWorkName(raw)
    if (!name || GENERIC.test(name) || HARNESS_ONLY.test(name)) return null
    if (same(name, input.role) || reserved.includes(name.toLowerCase()))
      return null
    if (
      !input.isRoot &&
      vsContext &&
      [input.parentTitle, input.runTitle, input.issueTitle].some((title) =>
        sameCleaned(name, title)
      )
    )
      return null
    return name
  }
  const ordered: (string | null)[] = input.isRoot
    ? [
        usable(input.sessionTitle, false),
        usable(input.runTitle, false),
        usable(input.issueTitle, false),
        usable(input.assignedIssueTitle, false),
        usable(input.currentTask, false),
        usable(input.pendingTask, false),
        usable(input.doneTask, false),
      ]
    : [
        usable(input.sessionTitle, true),
        usable(input.briefTitle, true),
        usable(input.taskTitle, true),
        usable(input.assignedIssueTitle, true),
        usable(input.currentTask, true),
        usable(input.pendingTask, true),
        usable(input.doneTask, true),
      ]
  const seen = new Set<string>()
  const names: string[] = []
  for (const name of ordered) {
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    names.push(name)
  }
  return [...names, UNTITLED_WORK]
}

export const resolveWorkName = (input: WorkNameInput): string =>
  workNameCandidates(input)[0]!

/**
 * One whitespace-normalised line of at most `max` characters, cut at a word
 * boundary. System boilerplate (auto-end notices) is not a work summary.
 */
export function summarizeWork(
  ...sources: (string | null | undefined)[]
): string | null {
  for (const source of sources) {
    const text = squash(source ?? '')
    if (!text || BOILERPLATE_SUMMARY.some((pattern) => pattern.test(text)))
      continue
    return truncateAtWord(text, 180)
  }
  return null
}

function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max + 1)
  const space = cut.lastIndexOf(' ')
  const head = (
    space > max * 0.6 ? cut.slice(0, space) : cut.slice(0, max)
  ).replace(/[\s,;:.\-–—]+$/, '')
  return `${head}…`
}
