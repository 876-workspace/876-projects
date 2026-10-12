import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import { effectiveAuthorityRole, requireToolCapability } from './authorization'
import type { Config } from './config'
import { toolError, withToolErrorBoundary, type ToolResult } from './format'
import { DelegationError, resolveDelegationPrincipal } from './principal'
import { MCP_TOOL_POLICY } from './tool-policy'

/** Enforce authority on every invocation, including tools on the full surface. */
export function withToolAuthorization(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: unknown,
        handler: (...args: unknown[]) => Promise<ToolResult>
      ) =>
        register(
          name,
          definition,
          withToolErrorBoundary(async (...args: unknown[]) => {
            // Revocation, rotation, and execution termination invalidate a token
            // before its expiry; startup verification cannot enforce that.
            if (config.delegationToken) {
              try {
                const principal = await resolveDelegationPrincipal(
                  client,
                  config
                )
                if (!principal)
                  throw new DelegationError('Missing delegation token')
                config.principal = principal
              } catch (error) {
                if (!(error instanceof DelegationError)) throw error
                return toolError({
                  code: 'auth/credential-rejected',
                  message: 'The delegation credential is no longer valid.',
                })
              }
            }
            const policy = MCP_TOOL_POLICY[name]
            if (!policy && effectiveAuthorityRole(config) !== 'orchestrator')
              return toolError({
                code: 'auth/forbidden-capability',
                message: 'This tool has no delegated authority policy.',
              })
            if (policy) {
              const denied = requireToolCapability(
                config,
                policy.capability,
                policy.access
              )
              if (denied) return denied
            }
            return handler(...args)
          })
        )
    },
  })
}
