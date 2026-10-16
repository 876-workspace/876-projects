import { createProjectsOperatorClient } from './server.js'
import { validateConfig } from './config.js'
import { runChildCommand } from './capture/process-presence.js'
import { runNativePresence } from './capture/native-presence.js'

function warn(message: string) {
  process.stderr.write(`${message}\n`)
}

async function main() {
  const argv = process.argv.slice(2)
  if (argv[0] === '--native-session') {
    const [, harness, path, rawHostPid] = argv
    if (
      (harness !== 'codex' && harness !== 'muse') ||
      !path ||
      !rawHostPid ||
      argv.length !== 4
    ) {
      warn(
        'Usage: 876-projects-presence --native-session <codex|muse> <session-log> <host-pid>'
      )
      process.exitCode = 2
      return
    }
    const config = validateConfig(process.env)
    const lifetime = new AbortController()
    const shutdown = (signal: 'SIGINT' | 'SIGTERM') => {
      warn(`[876 Projects presence] native adapter stopping; signal=${signal}.`)
      lifetime.abort()
    }
    const interrupt = () => shutdown('SIGINT')
    const terminate = () => shutdown('SIGTERM')
    process.once('SIGINT', interrupt)
    process.once('SIGTERM', terminate)
    try {
      await runNativePresence(
        createProjectsOperatorClient(config),
        config,
        process.env,
        path,
        harness,
        Number(rawHostPid),
        lifetime.signal,
        warn
      )
    } finally {
      lifetime.abort()
      process.off('SIGINT', interrupt)
      process.off('SIGTERM', terminate)
    }
    return
  }
  const separator = argv.indexOf('--')
  const commandArgs = separator >= 0 ? argv.slice(separator + 1) : []
  const [command, ...args] = commandArgs
  if (!command) {
    warn('Usage: 876-projects-presence -- <command> [args...]')
    process.exitCode = 2
    return
  }

  let config
  let client
  try {
    config = validateConfig(process.env)
    client = createProjectsOperatorClient(config)
  } catch {
    warn(
      '[876 Projects presence] config unavailable. PRESENCE REPAIR REQUIRED: restore operator configuration, verify the lease, and repair before continuing work.'
    )
  }

  process.exitCode = await runChildCommand(command, args, {
    ...(config && client ? { config, client } : {}),
    warn,
  })
}

void main().catch((error) => {
  const reason = error instanceof Error ? error.message : 'unknown'
  warn(
    `[876 Projects presence] ${reason}; no lease established. PRESENCE REPAIR REQUIRED: repair the adapter and verify the lease before continuing work.`
  )
  process.exitCode = 1
})
