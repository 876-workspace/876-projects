/**
 * The `eight76` process, built as `dist/cli.js`. A queued `eight76 heavy` waits
 * inside its own process for as long as the queue takes, so that group loads
 * only the heavy module: the whole CLI costs about four times the memory.
 * Keep static imports here light.
 */
import { homedir } from 'node:os'

import { staleCliBuildWarning } from './build-currency.js'
import type { CliOutput } from './cli.js'
import { hostEnvironmentFromProcess } from './env.js'
import { wantsHelp } from './help-flag.js'
import { localToolsRepo } from './local-tools-paths.js'

const argv = process.argv.slice(2)
const [group, command] = argv

// Hooks stay silent; every other command warns once when this build predates
// the sources.
if (group !== 'hook') {
  const warning = staleCliBuildWarning(undefined, localToolsRepo(homedir()))
  if (warning) console.error(warning)
}

const out: CliOutput = {
  log: (message: string) => console.log(message),
  error: (message: string) => console.error(message),
}

async function run(): Promise<number> {
  const env = hostEnvironmentFromProcess()
  // Help is answered by the whole CLI, which holds every command's usage.
  if (group === 'heavy' && !wantsHelp(argv)) {
    const { commandHeavy } = await import('./heavy.js')
    return commandHeavy(env, out, argv.slice(1))
  }
  const { runCli } = await import('./cli.js')
  return runCli(argv, env, out)
}

void run().then(
  (code) => {
    process.exitCode = code
    // A harness may leave stdin open; hooks must never linger.
    // The edit check keeps its code: 2 blocks the edit.
    if (group === 'hook') process.exit(command === 'path-check' ? code : 0)
  },
  (error) => {
    console.error('eight76 failed:', error)
    process.exitCode = 1
  }
)
