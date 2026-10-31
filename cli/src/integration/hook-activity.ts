import { basename } from 'node:path'
import {
  sanitizeActivityText,
  type AgentActivityKind,
} from '@876/projects/agent-activity'

/**
 * Derives a short "doing now" line from a tool event. Privacy rule: only the
 * tool category and a file basename leave the machine. Bash is mapped by the
 * program name (first word) alone; arguments, prompts, file contents and tool
 * output are never read into the result.
 */
export interface DerivedActivity {
  text: string
  kind: AgentActivityKind
}

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

function fileName(input: Record<string, unknown>): string | null {
  const raw = [
    input.file_path,
    input.filePath,
    input.path,
    input.notebook_path,
  ].find(
    (value): value is string => typeof value === 'string' && value.length > 0
  )
  if (!raw) return null
  const name = basename(raw)
  return /^[\w.@+ -]{1,80}$/.test(name) ? name : null
}

const BASH: Record<string, DerivedActivity> = {}
const bash = (names: string, activity: DerivedActivity) => {
  for (const name of names.split(' ')) BASH[name] = activity
}
bash('vitest jest pytest mocha phpunit rspec', {
  text: 'Running tests',
  kind: 'running',
})
bash('tsc', { text: 'Type-checking', kind: 'running' })
bash('eslint prettier biome oxlint ruff', { text: 'Linting', kind: 'running' })
bash('git gh', { text: 'Using git', kind: 'running' })
bash('pnpm npm yarn bun npx pnpx', {
  text: 'Running a package script',
  kind: 'running',
})
bash('grep rg ag find fd ack', { text: 'Searching code', kind: 'searching' })
bash('cat ls head tail less wc tree stat file', {
  text: 'Reading files',
  kind: 'reading',
})
bash('curl wget', { text: 'Making a web request', kind: 'running' })
bash('docker podman kubectl', { text: 'Using containers', kind: 'running' })
bash('cargo go make cmake gradle mvn dotnet', {
  text: 'Building',
  kind: 'running',
})
bash('python python3 node deno', { text: 'Running a script', kind: 'running' })
bash('sleep', { text: 'Waiting', kind: 'waiting' })

/** First word of the command, ignoring env assignments and common wrappers. */
function program(command: string): string | null {
  const words = command.trim().split(/\s+/)
  let i = 0
  while (
    i < words.length &&
    (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]!) ||
      ['sudo', 'time', 'nice', 'env', 'exec', 'command'].includes(words[i]!))
  )
    i++
  const word = words[i]
  return word ? basename(word).toLowerCase() : null
}

export function deriveToolActivity(
  toolName: string,
  toolInput: unknown
): DerivedActivity | null {
  const bare = (toolName.split(/__|\./).pop() ?? toolName).toLowerCase()
  const input = rec(toolInput)
  switch (bare) {
    case 'edit':
    case 'multiedit':
    case 'write':
    case 'notebookedit':
    case 'apply_patch':
    case 'patch': {
      const name = fileName(input)
      return {
        text: name ? `Editing ${name}` : 'Editing files',
        kind: 'editing',
      }
    }
    case 'read': {
      const name = fileName(input)
      return {
        text: name ? `Reading ${name}` : 'Reading files',
        kind: 'reading',
      }
    }
    case 'grep':
    case 'glob':
    case 'list':
      return { text: 'Searching code', kind: 'searching' }
    case 'webfetch':
    case 'websearch':
      return { text: 'Searching the web', kind: 'searching' }
    case 'agent':
    case 'task':
      return { text: 'Delegating', kind: 'delegating' }
    case 'bash':
    case 'shell':
    case 'exec_command':
    case 'local_shell': {
      const command = typeof input.command === 'string' ? input.command : ''
      const name = command ? program(command) : null
      return (
        (name && BASH[name]) || { text: 'Running a command', kind: 'running' }
      )
    }
    default:
      return null
  }
}

/** Past the verb of a present-tense plan label, what kind of work it is. */
export function kindFromPlanText(text: string): AgentActivityKind {
  if (
    /^(edit|writ|updat|implement|add|fix|refactor|creat|renam|chang)/i.test(
      text
    )
  )
    return 'editing'
  if (/^(read|review|inspect|check|examin|understand|explor)/i.test(text))
    return 'reading'
  if (/^(search|find|investigat|look)/i.test(text)) return 'searching'
  if (/^(run|test|build|verif|lint|typecheck|migrat)/i.test(text))
    return 'running'
  if (/^(delegat|launch|spawn)/i.test(text)) return 'delegating'
  return 'thinking'
}

export const planActivity = (activeForm: string) => {
  const text = sanitizeActivityText(activeForm)
  return text ? { text, kind: kindFromPlanText(text) } : null
}
