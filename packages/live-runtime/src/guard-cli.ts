import { adapterFor } from './adapters/harnesses'
import { brokerCall, brokerSocketPath } from './ipc'
import { buildAttachCandidate, runGuard } from './guard'

function readStdin(): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => {
      data += chunk
    })
    process.stdin.on('end', () => resolve(data))
    process.stdin.on('error', reject)
  })
}

function numberFlag(name: string): number | undefined {
  const argv = process.argv.slice(2)
  const index = argv.indexOf(name)
  if (index < 0 || index + 1 >= argv.length) return undefined
  const value = Number(argv[index + 1])
  return Number.isFinite(value) && value >= 0 ? value : undefined
}

async function main() {
  const [mode, harnessId] = process.argv.slice(2)
  if (
    (mode !== 'pretooluse' &&
      mode !== 'session-start' &&
      mode !== 'mirror-todos') ||
    !harnessId ||
    !adapterFor(harnessId)
  ) {
    process.stderr.write(
      'Usage: 876-guard <pretooluse|session-start|mirror-todos> <claude-code|codex|muse-code> [--hold-ms N] [--total-ms N]\n'
    )
    process.exitCode = mode === 'pretooluse' ? 2 : 0
    return
  }
  const holdMaxMs = numberFlag('--hold-ms')
  const totalBudgetMs = numberFlag('--total-ms')
  const socketPath =
    process.env['PROJECTS_BROKER_SOCKET']?.trim() || brokerSocketPath()
  const stdin = await readStdin()
  const output = await runGuard({
    mode,
    harnessId,
    stdin,
    ...(mode === 'session-start'
      ? {
          attach: buildAttachCandidate(
            harnessId,
            stdin,
            process.env,
            process.pid
          ),
        }
      : {}),
    policy: {
      ...(holdMaxMs !== undefined ? { holdMaxMs } : {}),
      ...(totalBudgetMs !== undefined ? { totalBudgetMs } : {}),
    },
    broker: {
      mirrorTodos: (input) =>
        brokerCall(socketPath, 'todos', {
          harness: input.harness,
          sessionId: input.sessionId,
          extraction: input.extraction as Record<string, unknown> | null,
        }),
      guardSeen: (input) => brokerCall(socketPath, 'guardSeen', { ...input }),
      attach: (input) =>
        brokerCall(socketPath, 'attach', {
          ...input,
        }) as Promise<{ attached: boolean; reason?: string; recipe: boolean }>,
      check: (input) =>
        brokerCall(socketPath, 'check', { ...input }) as Promise<{
          admitted: boolean
          state: string
          reasonCode: string | null
        }>,
      heal: (input) =>
        brokerCall(socketPath, 'heal', { ...input }, 25_000) as Promise<{
          admitted: boolean
          state: string
          reasonCode: string | null
        }>,
    },
  })
  if (output.stdout) process.stdout.write(output.stdout)
  if (output.stderr) process.stderr.write(`${output.stderr}\n`)
  process.exitCode = output.exitCode
}

void main().catch((error) => {
  // Fail closed even when the CLI itself breaks. Session-start and the todo
  // mirror still never block: enforcement lands on tool calls instead.
  const mode = process.argv[2]
  if (mode === 'pretooluse') {
    process.stderr.write(
      `876 Projects guard failed (${error instanceof Error ? error.message : 'unknown'}); changes are paused.\n`
    )
    process.exitCode = 2
  }
})
