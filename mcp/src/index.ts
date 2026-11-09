import { serveStdio } from '@modelcontextprotocol/server/stdio'

import { mcpClientIdentity, mcpStaleBuildWarning } from './build-info.js'
import { loadConfig } from './config.js'
import { DelegationError, resolveDelegationPrincipal } from './principal.js'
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
  const config = loadConfig()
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

  const handle = serveStdio(() => createFeatureAwareMcpServer(config, client), {
    legacy: 'serve',
    onerror: (error) => {
      console.error('Projects MCP server error:', error)
    },
  })

  const identity = mcpClientIdentity()
  console.error(
    `876 Projects MCP server running on stdio (MCP 2026-07-28 + legacy), revision ${identity.revision}, client contract ${identity.contract}`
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
