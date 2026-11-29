import { realpathSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runGuard, type GuardDependencies } from './runner.js'

export type ParsedGuardCli = {
  tool: string
  args: string[]
  selfPath?: string
}

/** Parse invocation arguments either from the shell prefilter (`--guard-self`) or direct symlink execution. */
export function parseGuardMainArgs(argv: readonly string[]): ParsedGuardCli {
  const scriptPath = argv[1] ?? ''
  const args = argv.slice(2)

  if (args[0] === '--guard-self' && args[1] && args[2] === '--') {
    return {
      tool: basename(args[1]),
      args: args.slice(3),
      selfPath: args[1],
    }
  }

  return {
    tool: basename(scriptPath),
    args,
    ...(scriptPath ? { selfPath: scriptPath } : {}),
  }
}

export async function runGuardCli(
  argv: readonly string[] = process.argv,
  deps: GuardDependencies = {},
): Promise<number> {
  const parsed = parseGuardMainArgs(argv)
  if (!parsed.tool || parsed.tool === 'guard.js' || parsed.tool === 'main.ts') {
    const write =
      deps.stderr ??
      ((line: string) => {
        process.stderr.write(line.endsWith('\n') ? line : `${line}\n`)
      })
    write('876-guard: invoke through a guarded tool symlink on PATH.')
    return 127
  }
  return runGuard(parsed.tool, parsed.args, {
    ...deps,
    selfPath: deps.selfPath ?? parsed.selfPath,
  })
}

function isInvokedAsCli(): boolean {
  const entryArg = process.argv[1]
  if (!entryArg) return false
  try {
    return realpathSync(entryArg) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isInvokedAsCli()) {
  const code = await runGuardCli(process.argv)
  process.exitCode = code
}
