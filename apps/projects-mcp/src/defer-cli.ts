import {
  resolveTrackingRoot,
  writePendingTracking,
} from './pending-tracking.js'

function flagValue(argv: string[], name: string): string | null {
  const index = argv.indexOf(name)
  if (index < 0 || index + 1 >= argv.length) return null
  return argv[index + 1] ?? null
}

function usage(): string {
  return [
    'Usage: 876-projects-tracking-defer --summary "..." [--harness <key> --project <hint> --issue <hint> --session <id>]',
    '',
    'Writes a gitignored .876/pending-tracking/ reconciliation note for work',
    'done while Projects tracking is unavailable. Never uses the network.',
  ].join('\n')
}

async function main() {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(`${usage()}\n`)
    return
  }
  const summary = flagValue(argv, '--summary')
  if (!summary) {
    process.stderr.write(`${usage()}\n`)
    process.exitCode = 2
    return
  }

  // pnpm sets INIT_CWD to the original invocation directory; package
  // scripts otherwise run in package context. Resolve the repository root
  // from there so notes always land in the canonical location.
  const { path } = writePendingTracking({
    root: resolveTrackingRoot(process.env.INIT_CWD ?? process.cwd()),
    harness: flagValue(argv, '--harness') ?? 'unknown',
    session:
      flagValue(argv, '--session') ?? new Date().toISOString().slice(0, 10),
    summary,
    projectHint: flagValue(argv, '--project'),
    issueHint: flagValue(argv, '--issue'),
  })
  process.stdout.write(`${path}\n`)
}

void main().catch((error) => {
  process.stderr.write(
    `[876 Projects tracking-defer] ${error instanceof Error ? error.message : 'failed'}\n`
  )
  process.exitCode = 1
})
