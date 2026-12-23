import type { WorkHandoff } from './work-handoffs.js'

export type WorkHandoffPromptInput = {
  handoff: WorkHandoff
  /** The key just issued, or null for an agent that cannot reach Projects. */
  key: string | null
  /** Base URL of the Projects API the agent reports to. */
  apiUrl: string
  repository: string | null
  integrationBranch: string | null
  /** The plan folder in the repository, such as `plans/cloud-agent-handoffs`. */
  planPath: string | null
}

/** A title is written by a person or an agent; it must stay on its own line. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim()

/** Leaves an ordinary URL readable and quotes one the shell would change. */
const shellWord = (value: string) =>
  /^[A-Za-z0-9_./:@%+=,-]+$/.test(value)
    ? value
    : `'${value.replace(/'/g, `'\\''`)}'`

/**
 * Whether a cloud agent could never reach this address because it names the
 * machine it is read on.
 */
export function isLoopbackApiUrl(apiUrl: string): boolean {
  let host: string
  try {
    host = new URL(apiUrl).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return false
  }
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    /^127\./.test(host) ||
    host === '0.0.0.0' ||
    host === '[::1]' ||
    host === '[::]' ||
    /^\[::ffff:7f[0-9a-f]{2}:/.test(host)
  )
}

export const LOOPBACK_HANDOFF_MESSAGE =
  'A cloud agent cannot reach this Projects server.'

function placeLines(input: WorkHandoffPromptInput): string[] {
  const places: Array<[string, string | null]> = [
    ['Repository', input.repository],
    ['Integration branch', input.integrationBranch],
    ['Plan folder', input.planPath],
  ]
  return places.flatMap(([label, value]) =>
    value ? [`${label}: ${oneLine(value)}`] : []
  )
}

function ruleLines(): string[] {
  return [
    'How to work:',
    '- Read AGENTS.md and the plan before you change anything.',
    '- Do the Briefs in this order. Use one branch and open one pull request for each Brief.',
    '- Do not merge anything.',
    '- Use Conventional Commits. Add no attribution footers and no model names.',
    '- Write the report file that each Brief asks for.',
    '- Work straight through. If something blocks a part, record it in the report and go on with the rest.',
  ]
}

function reportingLines(apiUrl: string, key: string): string[] {
  const base = apiUrl.replace(/\/+$/, '')
  const auth = '-H "Authorization: Bearer $K"'
  const json = '-H "Content-Type: application/json"'
  return [
    'Report your progress to 876 Projects with these commands. The key works only for this handoff. Never commit it, print it in a report or put it in a pull request.',
    '',
    `export H=${shellWord(`${base}/handoff`)}`,
    `export K=${shellWord(key)}`,
    '',
    `See your work:    curl -sS ${auth} $H`,
    `Start Brief 1:    curl -sS -X POST ${auth} $H/items/1/start`,
    `Say what you do:  curl -sS -X POST ${auth} ${json} -d '{"message":"Running the tests"}' $H/items/1/update`,
    `If blocked:       curl -sS -X POST ${auth} ${json} -d '{"message":"Why"}' $H/items/1/blocked`,
    `Finish Brief 1:   curl -sS -X POST ${auth} -H "Content-Type: text/markdown" --data-binary @<report file> "$H/items/1/finish?result=completed&pullRequest=<url>"`,
    '',
    'Send start before you change code, an update at each step of the Brief and at least every 20 minutes of work, and finish after the pull request is open. If a request fails, try it once more, then carry on working. Never stop because reporting failed.',
  ]
}

/**
 * The text a person pastes into a cloud agent. It is the only place outside
 * the API's answer that holds the key, so callers print it and store nothing.
 */
export function buildWorkHandoffPrompt(input: WorkHandoffPromptInput): string {
  const { handoff, key } = input
  const places = placeLines(input)
  const sections = [
    ...(places.length ? [places] : []),
    [
      'Do all of this work yourself in this session. Never start, delegate to or hand off to another agent.',
    ],
    [
      'Your Briefs:',
      ...handoff.items.map(
        (item) =>
          `${item.position}. ${oneLine(item.title)} (${oneLine(item.briefKey)})`
      ),
    ],
    ruleLines(),
    ...(key
      ? [
          reportingLines(input.apiUrl, key),
          [
            'The commands show Brief 1; use the number of the Brief you are on.',
            'Set H and K again if a command says they are empty.',
            ...(input.planPath
              ? []
              : [
                  'Read the full text of a Brief before you start it:',
                  'curl -sS -H "Authorization: Bearer $K" $H/items/1/brief',
                ]),
          ],
        ]
      : [
          [
            'Projects cannot hear from you. Put everything in the report files.',
          ],
        ]),
    [
      'When every Brief is done, finish with a list of the pull requests and anything that is unfinished.',
    ],
  ]
  return `${sections.map((lines) => lines.join('\n')).join('\n\n')}\n`
}
