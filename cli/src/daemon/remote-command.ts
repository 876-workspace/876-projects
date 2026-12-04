/**
 * Parsing of `eight76 heavy` keys and remote commands. A queued heavy job loads
 * this module, so it must not import the queue or the daemon.
 */
import {
  remoteHeavyScriptSchema,
  remoteHeavyTargetSchema,
  workspaceFilterSchema,
  type RemoteHeavyScript,
} from '@876/projects/agent-daemon'

export const HEAVY_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/

export const CONTROL_OR_SHELL_META = /[\0\r\n\t\s;|&$`(){}<>'"\\~!*?]/

const MAX_TARGETS = 20

export type RemoteHeavyCommandSpec = {
  script: RemoteHeavyScript
  workspaceFilter: string | null
  targets: string[]
}

function assertNoHiddenSegments(token: string, label: string) {
  if (CONTROL_OR_SHELL_META.test(token) || token.includes('..')) {
    throw new Error(`Invalid ${label}`)
  }
  const segments = token.split('/')
  if (
    segments.some(
      (segment) =>
        segment.length === 0 || (segment.startsWith('.') && segment !== '.')
    )
  ) {
    throw new Error(`Invalid ${label}: unsafe path segment`)
  }
}

/** Validate a pnpm workspace filter without parent traversal or shell metacharacters. */
export function validateWorkspaceFilter(token: string): string {
  const parsed = workspaceFilterSchema.safeParse(token)
  if (!parsed.success) {
    throw new Error(`Invalid workspace filter: ${token}`)
  }
  assertNoHiddenSegments(parsed.data, 'workspace filter')
  return parsed.data
}

/** Validate a positional test target filter without leading flags, traversal, or metacharacters. */
export function validateRemoteTarget(target: string): string {
  const parsed = remoteHeavyTargetSchema.safeParse(target)
  if (!parsed.success) {
    throw new Error(`Invalid test target filter: ${target}`)
  }
  assertNoHiddenSegments(parsed.data, 'test target filter')
  return parsed.data
}

/** Validate and normalize a structured remote heavy command specification. */
export function validateRemoteHeavyCommandSpec(input: {
  script: string
  workspaceFilter?: string | null
  targets?: readonly string[]
}): RemoteHeavyCommandSpec {
  const scriptParsed = remoteHeavyScriptSchema.safeParse(input.script)
  if (!scriptParsed.success) {
    throw new Error(
      'Remote heavy jobs only allow root scripts: typecheck, test, or build'
    )
  }
  const script = scriptParsed.data
  const workspaceFilter =
    input.workspaceFilter !== undefined && input.workspaceFilter !== null
      ? validateWorkspaceFilter(input.workspaceFilter)
      : null
  const rawTargets = input.targets ?? []
  if (rawTargets.length > 0 && script !== 'test') {
    throw new Error(
      'Extra target filters are only allowed with the test script'
    )
  }
  if (rawTargets.length > MAX_TARGETS) {
    throw new Error(`Too many test target filters (maximum ${MAX_TARGETS})`)
  }
  const targets = rawTargets.map((target) => validateRemoteTarget(target))
  return { script, workspaceFilter, targets }
}

/** Parse a CLI command vector into a validated root script specification. */
export function parseRemoteHeavyCommand(
  command: readonly string[]
): RemoteHeavyCommandSpec {
  if (command.length === 0) {
    throw new Error('Remote heavy command cannot be empty')
  }
  let index = 0
  let usesPnpm = false
  if (command[0] === 'pnpm') {
    usesPnpm = true
    index = 1
  }
  let workspaceFilter: string | null = null
  while (index < command.length) {
    const token = command[index]!
    let rawFilter: string | undefined
    if (token === '--filter' || token === '-F') {
      rawFilter = command[index + 1]
      if (!rawFilter) throw new Error(`Missing value for ${token}`)
      index += 2
    } else if (token.startsWith('--filter=')) {
      rawFilter = token.slice('--filter='.length)
      index += 1
    } else if (token.startsWith('-F=')) {
      rawFilter = token.slice('-F='.length)
      index += 1
    } else {
      break
    }
    if (workspaceFilter !== null) {
      throw new Error(
        'Only one --filter workspace filter is allowed for remote heavy jobs'
      )
    }
    workspaceFilter = rawFilter
  }
  if (usesPnpm && command[index] === 'run') {
    index += 1
  }
  const script = command[index]
  if (!script) {
    throw new Error(
      'Remote heavy command must specify typecheck, test, or build'
    )
  }
  index += 1
  const tail = command.slice(index)
  const extraArgs = tail[0] === '--' ? tail.slice(1) : tail
  return validateRemoteHeavyCommandSpec({
    script,
    workspaceFilter,
    targets: extraArgs,
  })
}
