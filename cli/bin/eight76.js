#!/usr/bin/env node
// The `eight76` command of the package. It is kept in Git so that pnpm can link
// it before the first build, and it loads the built CLI.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const built = new URL('../dist/cli.js', import.meta.url)

if (existsSync(built)) {
  // The CLI finds its daemon and guard beside the script it runs as.
  process.argv[1] = fileURLToPath(built)
  await import(built.href)
} else {
  console.error(
    `eight76 is not built: ${fileURLToPath(built)} is missing. In the 876 Projects checkout run: pnpm --filter @876/agent-runtime build`
  )
  process.exitCode = 1
}
