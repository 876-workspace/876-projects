import type { HarnessKey } from '@876/projects/agent-lineage'
import { harnessRefKey } from '@876/projects/agent-lineage'

import { findSessionFiles } from './session-artifacts.js'
import { createClaudeUsageParser } from './usage-claude.js'
import { createCodexUsageParser } from './usage-codex.js'
import { grokUsageReader } from './usage-grok.js'
import { opencodeUsageReader } from './usage-opencode.js'
import {
  readSessionFiles,
  type SessionFileParser,
  type SessionReadState,
  type UsageRecord,
} from './usage-session.js'

export type SessionReadInput = {
  homeDir: string
  /** The folder this launch used, when known. */
  configDir: string | null
  nativeSessionId: string
  /** The launch's model, for a file that names none. */
  fallbackModel?: string
  /** Whether a session that this one started has an execution of its own. */
  hasOwnExecution?: (nativeSessionId: string) => boolean
  /** Kept between reads of a running session. */
  state: { session: SessionReadState | null }
  /** The session has ended, so this is its last read. */
  final: boolean
  /** Told how many entries could not be read. */
  onSkipped: (count: number) => void
}

export type SessionRead =
  | {
      state: 'read'
      records: UsageRecord[]
      /** The tool's own total, only for checking. */
      harnessTotalTokens: number | null
      /** A file that also holds the limits of the account. */
      limitsFile?: string | null
    }
  | { state: 'missing' }
  | { state: 'failed'; reason: string }

/** Reads the usage that one tool stores for its sessions on this machine. */
export type SessionUsageReader = {
  harness: HarnessKey
  read(input: SessionReadInput): Promise<SessionRead>
}

/** Reads the session files of a tool, going on where the last read stopped. */
async function readFiles(
  input: SessionReadInput,
  harness: HarnessKey,
  createParser: () => SessionFileParser
) {
  const files = await findSessionFiles({ ...input, harness })
  const agents = files.agents.filter(
    (file) => !input.hasOwnExecution?.(file.agentId)
  )
  if (files.main.length === 0 && agents.length === 0) return null
  const session = (input.state.session ??= {
    parser: createParser(),
    files: new Map(),
  })
  await readSessionFiles({
    state: session,
    files: [...files.main.map((path) => ({ path, agentId: null })), ...agents],
    final: input.final,
    onSkipped: input.onSkipped,
  })
  return {
    state: 'read' as const,
    records: session.parser.records(input.final),
    harnessTotalTokens: session.parser.toolTotal(),
    mainFile: files.main[0] ?? null,
  }
}

const claudeUsageReader: SessionUsageReader = {
  harness: 'claude-code',
  async read(input) {
    const read = await readFiles(input, 'claude-code', () =>
      createClaudeUsageParser({ sessionId: input.nativeSessionId })
    )
    return read ?? { state: 'missing' }
  },
}

const codexUsageReader: SessionUsageReader = {
  harness: 'codex',
  async read(input) {
    const read = await readFiles(input, 'codex', () =>
      createCodexUsageParser({
        sessionId: input.nativeSessionId,
        fallbackModel: input.fallbackModel,
      })
    )
    return read ? { ...read, limitsFile: read.mainFile } : { state: 'missing' }
  },
}

/** Every tool that stores its usage. The usage of any other tool is unavailable. */
export const SESSION_USAGE_READERS: Readonly<
  Partial<Record<HarnessKey, SessionUsageReader>>
> = {
  'claude-code': claudeUsageReader,
  codex: codexUsageReader,
  grok: grokUsageReader,
  opencode: opencodeUsageReader,
}

/** The reader for any name that a tool is known by. */
export function sessionUsageReader(harness: string): SessionUsageReader | null {
  const key = harnessRefKey(harness)
  return (key && SESSION_USAGE_READERS[key]) ?? null
}

/** Reads one session; an error becomes a reason without a path in it. */
export async function readSessionUsage(
  reader: SessionUsageReader,
  input: SessionReadInput
): Promise<SessionRead> {
  try {
    return await reader.read(input)
  } catch (error) {
    return {
      state: 'failed',
      reason: error instanceof Error ? error.name : 'unknown error',
    }
  }
}
