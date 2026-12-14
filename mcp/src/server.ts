import { createProjectsServiceCredential } from '@876/projects/service'
import {
  createProjectsOperatorClient,
  type ProjectsOperatorClient,
} from '@876/projects/operator'
import { McpServer } from '@modelcontextprotocol/server'

import type { Config } from './config.js'
import { MCP_INSTRUCTIONS } from './agent-instructions.js'
import {
  registerAgentSessionTools,
  getRequestSession,
  adoptPidSession,
  noteSessionActivity,
} from './agent-session-tools.js'
import { requestClientInfo, setInitializedClientName } from './work-session.js'
import {
  registerDelegateTools,
  type DelegateToolsOptions,
} from './delegate-tools.js'
import { mcpClientVersion, mcpIdentityHeaders } from './build-info.js'
import { registerGuidanceResources } from './guidance-tools.js'
import { serviceCredential } from './service-credential.js'
import { registerProjectTools } from './tool-definitions.js'
import { withConformingOutput } from './tool-output.js'
import {
  credentialDenial,
  withToolAuthorization,
} from './tool-authorization.js'
import { withForgivingInput } from './tool-input.js'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { withCardDelivery } from './card-delivery.js'
import { withLiveGuidance } from './live-guidance.js'
import {
  withNoticeAppender,
  type NoticeAppenderOptions,
} from './notice-appender.js'
import {
  createOperationRegistrar,
  createOperationRegistry,
  type OperationRegistry,
} from './operations/index.js'
import { createFeatureCache } from './feature-cache.js'
import { registerGatewayTools } from './gateway/index.js'
import { createFleetReader } from './fleet.js'
import { mcpToolSignal } from './request-guard.js'
import {
  DEFAULT_FEATURES,
  filterFeatureInstructions,
} from './feature-policy.js'

const PROJECTS_REQUEST_TIMEOUT_MS = 15_000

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
    fetch: async (url, options) => {
      const headers = new Headers(options?.headers)
      for (const [name, value] of Object.entries(mcpIdentityHeaders()))
        headers.set(name, value)
      headers.set('x-issue-actor-type', 'agent')
      headers.set(
        'x-issue-actor-id',
        config.principal?.grant.executionId ??
          getRequestSession() ??
          'mcp-client'
      )
      if (
        config.defaultUserId &&
        !config.delegationToken &&
        !config.connectCredential &&
        !headers.has('x-actor-user-id')
      ) {
        headers.set('x-actor-user-id', config.defaultUserId)
      }
      const request = mcpToolSignal()
      const deadline = AbortSignal.timeout(PROJECTS_REQUEST_TIMEOUT_MS)
      const signal = AbortSignal.any([
        deadline,
        ...(request ? [request] : []),
        ...(options?.signal ? [options.signal] : []),
      ])
      signal.throwIfAborted()
      const response = await fetch(url, { ...options, headers, signal })
      const activeSession = headers.get('x-876-agent-session')?.trim()
      if (activeSession && response.ok && !signal.aborted)
        noteSessionActivity(activeSession)
      return response
    },
    credential: serviceCredential(config),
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
        config.principal?.grant.executionId ??
          getRequestSession() ??
          'mcp-client'
      )
      if (
        config.defaultUserId &&
        !config.delegationToken &&
        !config.connectCredential &&
        !headers.has('x-actor-user-id')
      ) {
        headers.set('x-actor-user-id', config.defaultUserId)
      }
      const activeSession = headers.get('x-876-agent-session')?.trim()
      if (activeSession) noteSessionActivity(activeSession)
      return fetch(url, { ...options, headers })
    },
    credential: createProjectsServiceCredential({
      secretKey: config.secretKey,
      baseUrl: config.apiUrl,
    }),
  })
}

export function buildProjectsMcpServer(
  ...args: Parameters<typeof buildProjectsMcpServerWithRegistry>
): McpServer {
  return buildProjectsMcpServerWithRegistry(...args).server
}

/** Builds the server and the operation registry that captures every tool. */
export function buildProjectsMcpServerWithRegistry(
  config: Config,
  customClient?: ProjectsOperatorClient,
  featureOptions?: {
    initial: AgentFeatures
    onChange: (update: (features: AgentFeatures) => void) => void
  },
  delegateOptions?: DelegateToolsOptions,
  noticeOptions?: NoticeAppenderOptions
): { server: McpServer; registry: OperationRegistry } {
  const client = customClient ?? buildProjectsOperatorClient(config)
  let features = featureOptions?.initial ?? DEFAULT_FEATURES
  featureOptions?.onChange((next) => {
    features = next
  })

  const server = new McpServer(
    {
      name: '876-projects',
      version: mcpClientVersion(),
    },
    {
      instructions: filterFeatureInstructions(MCP_INSTRUCTIONS, features),
    }
  )

  server.server.oninitialized = () => {
    setInitializedClientName(server.server.getClientVersion()?.name)
    void adoptPidSession(
      server.server.getClientVersion()?.name,
      process.env,
      undefined,
      undefined,
      process.pid,
      config.organizationId
    ).catch((error) =>
      console.error('876 process identity unavailable:', error)
    )
  }

  const registry = createOperationRegistry({
    features: () => features,
    config,
    authenticate: () => credentialDenial(client, config),
  })
  const tools = withNoticeAppender(
    withLiveGuidance(
      withCardDelivery(
        withToolAuthorization(
          withForgivingInput(
            withConformingOutput(createOperationRegistrar({ registry }))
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
    () => requestClientInfo() ?? server.server.getClientVersion()
  )
  registerDelegateTools(tools, client, config, delegateOptions)
  registerGuidanceResources(server, client, config, () => features)
  const touchActivity = async (sessionId: string) => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const expired = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        resolve(false)
        controller.abort()
      }, 1500)
      timer.unref?.()
    })
    try {
      return await Promise.race([
        expired,
        client.agentSessions
          .retrieve(config.organizationId, sessionId, { signal: controller.signal })
          .then((result) => !controller.signal.aborted && result.error === null),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  // The gateway tools are the only tools on the server. They sit on the raw
  // server: the operations they dispatch to are already wrapped.
  const fleetReader = createFleetReader(client, config.organizationId)
  registerGatewayTools(
    server,
    registry,
    config,
    () => features,
    touchActivity,
    () => fleetReader.quota(),
    (caller) => fleetReader.digest(caller)
  )

  return { server, registry }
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
