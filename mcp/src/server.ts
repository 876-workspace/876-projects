import { createProjectsServiceCredential } from '@876/projects/service'
import {
  create876ProjectsOperatorClient,
  type ProjectsOperatorClient,
} from '@876/projects/operator'
import { McpServer } from '@modelcontextprotocol/server'

import type { Config } from './config.js'
import { instructionsForProfile } from './agent-instructions.js'
import {
  registerAgentSessionTools,
  getRequestSession,
} from './agent-session-tools.js'
import { registerGuidanceResources } from './guidance-tools.js'
import { serviceCredential } from './service-credential.js'
import { registerProjectTools } from './tool-definitions.js'
import { forToolProfile, type ProjectsMcpProfile } from './tool-profile.js'
import { withConformingOutput } from './tool-output.js'
import { withToolAuthorization } from './tool-authorization.js'

/**
 * Builds and returns a configured McpServer instance for 876 Projects.
 * Separated from transport connection to allow server creation in tests and stdio runners.
 */
export function createProjectsOperatorClient(
  config: Config
): ProjectsOperatorClient {
  return create876ProjectsOperatorClient({
    baseUrl: config.apiUrl,
    agentSessionId: getRequestSession,
    fetch: (url, options) => {
      const headers = new Headers(options?.headers)
      headers.set('x-issue-actor-type', 'agent')
      headers.set(
        'x-issue-actor-id',
        config.principal?.grant.executionId ?? 'mcp-client'
      )
      return fetch(url, { ...options, headers })
    },
    credential: config.delegationToken
      ? {
          headersFor: async () => ({
            data: { authorization: `Bearer ${config.delegationToken}` },
            error: null,
          }),
        }
      : serviceCredential(config.secretKey, config.apiUrl),
  })
}

/** Capture runtime client; its key is granted capture-specific scopes only. */
export function createCaptureProjectsOperatorClient(
  config: Config
): ProjectsOperatorClient {
  return create876ProjectsOperatorClient({
    baseUrl: config.apiUrl,
    fetch: (url, options) => {
      const headers = new Headers(options?.headers)
      headers.set('x-issue-actor-type', 'agent')
      headers.set(
        'x-issue-actor-id',
        config.principal?.grant.executionId ?? 'mcp-client'
      )
      return fetch(url, { ...options, headers })
    },
    credential: createProjectsServiceCredential({
      secretKey: config.secretKey,
      baseUrl: config.apiUrl,
    }),
  })
}

export function buildProjectsMcpServer(
  config: Config,
  customClient?: ProjectsOperatorClient
): McpServer {
  const client = customClient ?? createProjectsOperatorClient(config)

  const server = new McpServer(
    {
      name: '876-projects',
      version: '0.2.0',
    },
    {
      instructions: instructionsForProfile(config.profile ?? 'agent'),
    }
  )

  let updateProfile: (profile: ProjectsMcpProfile) => void = () => {}
  const tools = withToolAuthorization(
    forToolProfile(withConformingOutput(server), config.profile ?? 'agent', {
      onChange: (update) => {
        updateProfile = update
      },
    }),
    client,
    config
  )
  registerProjectTools(tools, client, config)
  registerAgentSessionTools(
    tools,
    client,
    config,
    () => server.server.getClientVersion(),
    (role) => {
      const base = config.profile ?? 'agent'
      if (base !== 'agent') return base
      const profile = role === 'orchestrator' ? 'orchestrator' : base
      updateProfile(profile)
      return profile
    }
  )
  registerGuidanceResources(server, client, config)

  return server
}
