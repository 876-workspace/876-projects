import { createProjectsServiceCredential } from '@876/projects/service'
import {
  createProjectsOperatorClient,
  type ProjectsOperatorClient,
} from '@876/projects/operator'
import { McpServer } from '@modelcontextprotocol/server'

import type { Config } from './config.js'
import { instructionsForProfile } from './agent-instructions.js'
import {
  registerAgentSessionTools,
  getRequestSession,
  adoptPidSession,
} from './agent-session-tools.js'
import {
  registerDelegateTools,
  type DelegateToolsOptions,
} from './delegate-tools.js'
import { mcpIdentityHeaders } from './build-info.js'
import { registerGuidanceResources } from './guidance-tools.js'
import { serviceCredential } from './service-credential.js'
import { registerProjectTools } from './tool-definitions.js'
import { forToolProfile, type ProjectsMcpProfile } from './tool-profile.js'
import { withConformingOutput } from './tool-output.js'
import { withToolAuthorization } from './tool-authorization.js'
import { withForgivingInput } from './tool-input.js'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { withCardDelivery } from './card-delivery.js'
import { withLiveGuidance } from './live-guidance.js'
import {
  withNoticeAppender,
  type NoticeAppenderOptions,
} from './notice-appender.js'
import { createFeatureCache } from './feature-cache.js'
import {
  DEFAULT_FEATURES,
  filterFeatureInstructions,
} from './feature-policy.js'

/**
 * Builds and returns a configured McpServer instance for 876 Projects.
 * Separated from transport connection to allow server creation in tests and stdio runners.
 */
export function buildProjectsOperatorClient(
  config: Config
): ProjectsOperatorClient {
  return createProjectsOperatorClient({
    baseUrl: config.apiUrl,
    agentSessionId: getRequestSession,
    fetch: (url, options) => {
      const headers = new Headers(options?.headers)
      for (const [name, value] of Object.entries(mcpIdentityHeaders()))
        headers.set(name, value)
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
export function buildCaptureProjectsOperatorClient(
  config: Config
): ProjectsOperatorClient {
  return createProjectsOperatorClient({
    baseUrl: config.apiUrl,
    fetch: (url, options) => {
      const headers = new Headers(options?.headers)
      for (const [name, value] of Object.entries(mcpIdentityHeaders()))
        headers.set(name, value)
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
  customClient?: ProjectsOperatorClient,
  featureOptions?: {
    initial: AgentFeatures
    onChange: (update: (features: AgentFeatures) => void) => void
  },
  delegateOptions?: DelegateToolsOptions,
  noticeOptions?: NoticeAppenderOptions
): McpServer {
  const client = customClient ?? buildProjectsOperatorClient(config)
  let features = featureOptions?.initial ?? DEFAULT_FEATURES
  const initialProfile =
    (config.profile ?? 'agent') === 'agent' &&
    config.principal?.scopeVersion === 2 &&
    config.principal.role === 'orchestrator'
      ? 'orchestrator'
      : (config.profile ?? 'agent')

  const server = new McpServer(
    {
      name: '876-projects',
      version: '0.2.0',
    },
    {
      instructions: filterFeatureInstructions(
        instructionsForProfile(initialProfile),
        features
      ),
    }
  )

  server.server.oninitialized = () => {
    void adoptPidSession(server.server.getClientVersion()?.name).catch(
      (error) => console.error('876 process identity unavailable:', error)
    )
  }

  let updateProfile: (profile: ProjectsMcpProfile) => void = () => {}
  const tools = withNoticeAppender(
    withLiveGuidance(
      withCardDelivery(
        withToolAuthorization(
          withForgivingInput(
            forToolProfile(withConformingOutput(server), initialProfile, {
              onChange: (update) => {
                updateProfile = update
              },
              features: featureOptions?.initial,
              onFeatures: (update) =>
                featureOptions?.onChange((next) => {
                  features = next
                  update(next)
                }),
            })
          ),
          client,
          config
        ),
        client,
        config,
        () => features
      ),
      client,
      config
    ),
    client,
    config,
    noticeOptions
  )
  registerProjectTools(tools, client, config, () => features)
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
    },
    () => features
  )
  registerDelegateTools(tools, client, config, delegateOptions)
  registerGuidanceResources(server, client, config, () => features)

  return server
}

/** Resolve configuration before discovery, then refresh it for this connection. */
export async function createFeatureAwareMcpServer(
  config: Config,
  client = buildProjectsOperatorClient(config)
): Promise<McpServer> {
  const cache = createFeatureCache(client, config.organizationId)
  let current = await cache.read()
  let updateFeatures: (features: AgentFeatures) => void = () => undefined
  const server = buildProjectsMcpServer(config, client, {
    initial: current,
    onChange: (update) => {
      updateFeatures = update
    },
  })
  const timer = setInterval(async () => {
    const next = await cache.read()
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      current = next
      updateFeatures(next)
      server.sendToolListChanged()
    }
  }, 60_000)
  timer.unref()
  const previousClose = server.server.onclose
  server.server.onclose = () => {
    clearInterval(timer)
    previousClose?.()
  }
  return server
}
