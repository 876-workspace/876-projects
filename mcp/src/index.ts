import { homedir } from 'node:os'

import { dropOtherSessionVariables } from '@876/projects/agent-lineage'
import { serveStdio } from '@modelcontextprotocol/server/stdio'

import { mcpClientIdentity, mcpStaleBuildWarning } from './build-info.js'
import { loadConfig, missingUserNote } from './config.js'
import { setIdentityNote } from './format.js'
import { DelegationError, resolveDelegationPrincipal } from './principal.js'
import { enableSharedLocalState } from './service-credential.js'
import {
  buildLabel,
  configureRequestGuard,
  createBuildWatch,
} from './request-guard.js'
import {
  createFeatureAwareMcpServer,
  buildProjectsOperatorClient,
} from './server.js'

async function main() {
  // The launcher records this after each build; it must not need credentials.
  if (process.argv.includes('--build-info')) {
    console.log(JSON.stringify(mcpClientIdentity()))
    return
  }
  await dropOtherSessionVariables()
  const config = await loadConfig()
  enableSharedLocalState(homedir())
  const client = buildProjectsOperatorClient(config)
  try {
    const principal = await resolveDelegationPrincipal(client, config)
    if (principal) config.principal = principal
  } catch (error) {
    if (error instanceof DelegationError) {
      console.error(`876 Projects MCP: ${error.message}`)
      process.exit(1)
    }
    throw error
  }
  const userNote = missingUserNote(config)
  setIdentityNote(userNote)
  if (userNote) console.error(`876 Projects MCP: ${userNote}`)

  // Stops after answering once a newer build is installed; the harness
  // relaunches the server on that build (PROJ-228).
  configureRequestGuard({
    watch: createBuildWatch(),
    onStale: (installed) => {
      console.error(
        `876 Projects MCP: exiting so the harness restarts it on build ${buildLabel(installed)}.`
      )
      // Let the last answer flush to stdout before closing.
      setTimeout(() => void shutdown(), 250)
    },
  })

  const handle = serveStdio(() => createFeatureAwareMcpServer(config, client), {
    legacy: 'serve',
    onerror: (error) => {
      console.error('Projects MCP server error:', error)
    },
  })

  const identity = mcpClientIdentity()
  console.error(
    `876 Projects MCP server running on stdio (MCP 2026-07-28 + legacy), version ${identity.version}, revision ${identity.revision}`
  )

  const staleBuild = mcpStaleBuildWarning()
  if (staleBuild) console.error(staleBuild)

  const shutdown = async () => {
    try {
      await handle.close()
    } catch {
      // Ignore close errors on exit
    }
    process.exit(0)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

void main().catch((error) => {
  console.error('876 Projects MCP failed to start:', error)
  process.exit(1)
})
