import { parseNativeRef } from '@876/projects/agent-lineage'

import { unwrappedWorkerCommand } from '../harnesses/worker-prompt-input.js'

/** What `eight76 resume` needs, written into the runtime binding by the daemon. */
export type ResumeMetadata = {
  harness: string
  nativeSessionId: string
  cwd: string
  command: string[]
}

/**
 * The documented "continue this session" form per harness. Harnesses not
 * listed have no verified resume command, so none is recorded for them.
 */
const RESUME_COMMANDS: Record<string, (id: string) => string[]> = {
  'claude-code': (id) => ['claude', '--resume', id],
  claude: (id) => ['claude', '--resume', id],
  codex: (id) => ['codex', 'resume', id],
  'codex-cli': (id) => ['codex', 'resume', id],
  opencode: (id) => ['opencode', 'run', '--session', id],
  cursor: (id) => ['cursor-agent', '--resume', id],
}

export function resumeCommandFor(
  harness: string,
  nativeSessionId: string
): string[] | null {
  return RESUME_COMMANDS[harness]?.(nativeSessionId) ?? null
}

/** Harness and native session id of a watched or managed process, when known. */
export function identifySession(entry: {
  nativeRef: string | null
  launch: { command: string[] } | null
}): { harness: string; nativeSessionId: string } | null {
  const ref = entry.nativeRef ? parseNativeRef(entry.nativeRef) : null
  if (ref) return { harness: ref.harness, nativeSessionId: ref.nativeSessionId }
  const command = unwrappedWorkerCommand(entry.launch?.command ?? [])
  const flag = command.indexOf('--session-id')
  const id = flag >= 0 ? command[flag + 1] : undefined
  const harness = command[0]?.split('/').pop()
  return id && harness ? { harness, nativeSessionId: id } : null
}

export function buildResumeMetadata(
  session: { harness: string; nativeSessionId: string },
  cwd: string
): ResumeMetadata | null {
  const command = resumeCommandFor(session.harness, session.nativeSessionId)
  return command ? { ...session, cwd, command } : null
}

const shellQuote = (word: string) =>
  /^[A-Za-z0-9_./:=@%+-]+$/.test(word)
    ? word
    : `'${word.replace(/'/g, `'\\''`)}'`

/** The one-line shell form `eight76 resume --print` shows. */
export function formatResumeCommand(
  resume: ResumeMetadata,
  parent?: string | null
): string {
  return [
    `cd ${shellQuote(resume.cwd)} &&`,
    ...(parent ? [`PROJECTS_PARENT_SESSION=${shellQuote(parent)}`] : []),
    resume.command.map(shellQuote).join(' '),
  ].join(' ')
}
