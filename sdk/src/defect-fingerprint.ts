import { createHash } from 'node:crypto'

import { normalizeRepository } from './repository-identity.js'

/**
 * A defect fingerprint says "this is the same failure" without a model: the
 * same repository, component, error code or exception class, and failing
 * command or test id give the same hash, on any machine. Volatile parts (ids,
 * timestamps, PIDs, ports, line numbers, temporary paths, hashes, absolute
 * paths, home directories and harness wording) are stripped first, and the
 * normalized parts are returned so a person can read why two failures matched.
 */
export const DEFECT_FINGERPRINT_VERSION = 'df1'

export type DefectFingerprintInput = {
  /** A remote URL or `host/owner/repo`; normalized the same way claims are. */
  repository: string
  /** Package or top folder of the failing path. Derived from `failingPath` when omitted. */
  component?: string
  /** Error code or exception class: `TS2345`, `ENOENT`, `PrismaClientKnownRequestError`. */
  errorCode?: string
  /** The failing command or test id. */
  target?: string
  /** A failing path, absolute or relative, used only to derive the component. */
  failingPath?: string
}

export type DefectFingerprintParts = {
  repository: string
  component: string
  errorCode: string
  target: string
}

export type DefectFingerprint = {
  /** `df1:` and twelve hex characters: short, stable, safe as an index key. */
  hash: string
  parts: DefectFingerprintParts
  /** The parts as one readable line. */
  normalized: string
}

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi
const ISO_TIME =
  /\b\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:z|[+-]\d{2}:?\d{2})?/gi
const CLOCK = /\b\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?\b/g
const DATE = /\b\d{4}-\d{2}-\d{2}\b/g
const PREFIXED_ID = /\b[a-z]{2,10}_[a-z0-9]{8,}\b/gi
const HEX_ADDRESS = /\b0x[0-9a-f]+\b/gi
const HEX_HASH = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,64}\b/gi
const PID = /\b(pid|ppid|process|thread|tid)([ =:#]+)\d+/gi
const PORT_AFTER_HOST =
  /\b(localhost|\d{1,3}(?:\.\d{1,3}){3}|\[::1?\]|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|dev|app|local|internal)):\d{2,5}\b/gi
const PORT_WORD = /\bport([ =:#]+)\d+/gi
const LINE_COL_SUFFIX = /(\.(?!(?:com|net|org|io|dev|app|local|internal)\b)[a-z]{1,5}):\d+(?::\d+)?/gi
const LINE_COL_PAREN = /(\.[a-z]{1,5})\(\d+,\d+\)/gi
const LINE_WORD = /\b(line|col|column|ln)([ =:#]+)\d+/gi
const DURATION = /\b\d+(?:\.\d+)?\s?(?:ms|µs|us|ns|s|sec|secs|seconds|m|min|mins)\b/gi
const LONG_NUMBER = /(?<![\w.])\d{5,}(?![\w])/g
const HARNESS_PREFIX =
  /^(?:\s*(?:●|⎿|⏺|✗|✖|×|>|\$|tool result:|bash(?: tool)?(?: failed)?:|command failed(?: with exit code \d+)?:?|error: command failed:?))+\s*/i

/** Directory names that start a repository-relative path, strongest first. */
const STRONG_ROOTS = new Set([
  'apps',
  'packages',
  'sdk',
  'cli',
  'mcp',
  'node_modules',
])
const WEAK_ROOTS = new Set(['src', 'lib', 'test', 'tests', 'dist', 'app'])
const TEMP_DIR =
  /(?:\/private)?\/(?:tmp|var\/tmp|var\/folders\/[^/]+\/[^/]+\/[tT])(?:\/[^\s"'`)\]:,;]*)?/g
const PATH_TOKEN =
  /(?<![\w.~@-])(?:[A-Za-z]:)?[\\/](?:[^\s"'`()<>[\]{},;|*?]+[\\/])*[^\s"'`()<>[\]{},;|*?:]+/g

/** `/Users/jo/code/876/apps/api/src/x.ts` and `/root/wt/x/apps/api/src/x.ts` both give `apps/api/src/x.ts`. */
function repoRelative(path: string): string {
  const posix = path.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/')
  if (!posix.startsWith('/')) return posix.replace(/^\.\//, '')
  const segments = posix.split('/').filter(Boolean)
  // Home directories are not part of a repository: `/Users/<name>`, `/home/<name>`, `/root`.
  let start = 0
  if (/^(users|home)$/i.test(segments[0] ?? '')) start = 2
  else if (segments[0] === 'root') start = 1
  const rest = segments.slice(start)
  const strong = rest.findIndex((segment) => STRONG_ROOTS.has(segment))
  if (strong >= 0) return rest.slice(strong).join('/')
  const weak = rest.findIndex((segment) => WEAK_ROOTS.has(segment))
  if (weak >= 0) return rest.slice(weak).join('/')
  return rest.slice(-2).join('/')
}

/** Strips everything that changes between two runs of the same failure. */
export function normalizeFailureText(text: string): string {
  let value = text.replace(ANSI, '').replace(/\r/g, '')
  value = value
    .split('\n')
    .map((line) => line.replace(HARNESS_PREFIX, ''))
    .join('\n')
  value = value.replace(TEMP_DIR, '<tmp>')
  value = value.replace(PATH_TOKEN, (token) => {
    if (token === '<tmp>') return token
    // URLs and `//` comments are not file paths.
    if (/^\/\//.test(token)) return token
    return repoRelative(token)
  })
  value = value
    .replace(UUID, '<id>')
    .replace(ISO_TIME, '<time>')
    .replace(DATE, '<time>')
    .replace(CLOCK, '<time>')
    .replace(HEX_ADDRESS, '<hex>')
    .replace(PREFIXED_ID, '<id>')
    .replace(PID, '$1$2<n>')
    .replace(PORT_AFTER_HOST, '$1:<port>')
    .replace(PORT_WORD, 'port$1<port>')
    .replace(LINE_COL_SUFFIX, '$1')
    .replace(LINE_COL_PAREN, '$1')
    .replace(LINE_WORD, '$1$2<n>')
    .replace(HEX_HASH, '<hash>')
    .replace(DURATION, '<dur>')
    .replace(LONG_NUMBER, '<n>')
  return value.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim().toLowerCase()
}

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/
const WRAPPERS = [
  /^cd\s+\S+\s*&&\s*/,
  /^eight76\s+heavy\b[^-]*(?:--[a-z-]+(?:\s+\S+)?\s+)*--\s+/,
  /^(?:pnpm|npm|npx)\s+(?:exec|run)\s+/,
  /^(?:npx|pnpm\s+dlx)\s+/,
]

/** A failing command as its program and arguments, without wrappers, env or paths. */
export function normalizeCommand(command: string): string {
  let value = command.trim()
  for (let changed = true; changed; ) {
    changed = false
    if (ENV_ASSIGNMENT.test(value)) {
      value = value.replace(ENV_ASSIGNMENT, '')
      changed = true
    }
    for (const wrapper of WRAPPERS)
      if (wrapper.test(value)) {
        value = value.replace(wrapper, '')
        changed = true
      }
  }
  return normalizeFailureText(value).replace(/^[a-z]:?\/\S*\//, '')
}

const CODE_PATTERNS = [
  /\b(TS\d{4})\b/,
  /\b(ERR_[A-Z0-9_]+)\b/,
  /\b(E(?:NOENT|ACCES|PERM|EXIST|ADDRINUSE|CONNREFUSED|CONNRESET|TIMEDOUT|NOMEM|MFILE|NOTEMPTY|ISDIR|NOTDIR))\b/,
  /\b([A-Z][A-Za-z0-9]+(?:Error|Exception))\b/,
  /\b(P\d{4})\b/,
  /\b(ISSUE_CLAIMED|SCOPE_CONFLICT|[A-Z]{3,}(?:_[A-Z0-9]+){1,})\b/,
]

/** The first error code or exception class named in a failure text. */
export function errorCodeOf(text: string): string | null {
  for (const pattern of CODE_PATTERNS) {
    const match = pattern.exec(text.replace(ANSI, ''))
    if (match?.[1]) return match[1]
  }
  return null
}

/** The component of a repository-relative path: `apps/api`, `sdk`, or the top folder. */
export function componentOf(path: string): string {
  const segments = repoRelative(path.trim()).split('/').filter(Boolean)
  if (segments.length === 0) return ''
  const [first, second] = segments
  if (
    (first === 'apps' || first === 'packages' || first === 'libs') &&
    second &&
    segments.length > 2
  )
    return `${first}/${second}`
  if (first === 'node_modules') return second ? `node_modules/${second}` : first
  // A bare file name has no folder; its component is the repository root.
  return segments.length > 1 ? first! : ''
}

function joinParts(parts: DefectFingerprintParts): string {
  return [parts.repository, parts.component, parts.errorCode, parts.target].join(
    ' | '
  )
}

export function computeDefectFingerprint(
  input: DefectFingerprintInput
): DefectFingerprint {
  const parts: DefectFingerprintParts = {
    repository: normalizeRepository(input.repository),
    component: (
      input.component?.trim() ||
      (input.failingPath ? componentOf(input.failingPath) : '')
    ).toLowerCase(),
    errorCode: (input.errorCode ?? '').trim().toLowerCase(),
    target: normalizeCommand(input.target ?? ''),
  }
  const hash = createHash('sha256')
    .update(JSON.stringify(parts), 'utf8')
    .digest('hex')
    .slice(0, 12)
  return {
    hash: `${DEFECT_FINGERPRINT_VERSION}:${hash}`,
    parts,
    normalized: joinParts(parts),
  }
}

const TEST_ID =
  /(?:^|\s)((?:[\w./-]+\.(?:test|spec)\.[cm]?[jt]sx?)(?:\s*(?:>|›|::)\s*[^\n]+)?)/
const FAIL_LINE = /^\s*(?:FAIL|✗|✖|×)\s+(.+)$/m
const FAILING_PATH =
  /((?:[A-Za-z]:)?[\\/]?(?:[\w.@-]+[\\/])+[\w.@-]+\.[cm]?[jt]sx?)(?::\d+|\(\d+,\d+\))?/g

/** The first path that names its package (`apps/api/...`), else the first path. */
function failingPathOf(text: string): string | undefined {
  const paths = [...text.matchAll(FAILING_PATH)].map((match) => match[1]!)
  return (
    paths.find((path) => {
      const first = repoRelative(path).split('/')[0] ?? ''
      return STRONG_ROOTS.has(first)
    }) ?? paths[0]
  )
}

/**
 * `eight76 claim --fingerprint-from <command|test id|error text>`: finds the
 * error code, failing path and test id in whatever the caller has, then
 * fingerprints them. A bare command line is the target when nothing else
 * names one.
 */
export function fingerprintFromText(
  repository: string,
  text: string,
  options: { command?: string; component?: string } = {}
): DefectFingerprint {
  const clean = text.replace(ANSI, '')
  const testId =
    FAIL_LINE.exec(clean)?.[1]?.trim() ?? TEST_ID.exec(clean)?.[1]?.trim()
  const failingPath = failingPathOf(clean)
  const code = errorCodeOf(clean)
  const firstLine = clean
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  const looksLikeCommand =
    !code &&
    !testId &&
    !failingPath &&
    /^(?:[A-Za-z_]\w*=\S+\s+)*(?:pnpm|npm|npx|node|tsc|vitest|eight76|git|cargo|go|python3?|make)\b/.test(
      firstLine ?? ''
    )
  return computeDefectFingerprint({
    repository,
    ...(options.component ? { component: options.component } : {}),
    errorCode:
      code ??
      (looksLikeCommand ? '' : normalizeFailureText(firstLine ?? '').slice(0, 80)),
    target: options.command ?? testId ?? (looksLikeCommand ? firstLine : '') ?? '',
    ...(failingPath ? { failingPath } : {}),
  })
}
