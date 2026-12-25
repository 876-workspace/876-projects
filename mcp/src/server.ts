import {
  readSessionState,
  retryRejectedServiceToken,
} from '@876/agent-runtime'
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
import {
  serviceCredential,
  sharedTokenStore,
} from './service-credential.js'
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
import { createFeatureCache, featureCacheShare } from './feature-cache.js'
import { registerGatewayTools } from './gateway/index.js'
import { createReferenceResolver } from './gateway/resolve.js'
import { createFleetReader } from './fleet.js'
import { mcpToolSignal, noteApiOutcome } from './request-guard.js'

import {
  DEFAULT_FEATURES,
  filterFeatureInstructions,
} from './feature-policy.js'

/** Statuses that mean the API is down or too slow, not that it refused. */
const OUTAGE_STATUSES = new Set([502, 503, 504])

/**
 * Builds and returns a configured McpServer instance for 876 Projects.
 * Separated from transport connection to allow server creation in tests and stdio runners.
 */
export function buildProjectsOperatorClient(
  config: Config
): ProjectsOperatorClient {
  const credential = serviceCredential(config)
  // A service token the API rejects is discarded and exchanged once more.
  const send = retryRejectedServiceToken(credential, (input, init) =>
    fetch(input, init)
  )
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
      const signal = AbortSignal.any([
        ...(request ? [request] : []),
        ...(options?.signal ? [options.signal] : []),
      ])
      signal.throwIfAborted()
      let response: Response
      try {
        response = await send(url, { ...options, headers, signal })
      } catch (error) {
        // A network error or the SDK's own deadline; not this call's end.
        if (!request?.aborted) noteApiOutcome('outage')
        throw error
      }
      noteApiOutcome(OUTAGE_STATUSES.has(response.status) ? 'outage' : 'answer')
      const activeSession = headers.get('x-876-agent-session')?.trim()
      // An unchanged session answers a conditional read with 304.
      const accepted = response.ok || response.status === 304
      if (activeSession && accepted && !signal.aborted)
        noteSessionActivity(activeSession)
      return response
    },
    credential,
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
      tokenStore: sharedTokenStore(config),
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
    resolveReferences: createReferenceResolver(client, config.organizationId),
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
        readSessionState(
          client.agentSessions,
          config.organizationId,
          sessionId,
          { signal: controller.signal }
        ).then((result) => !controller.signal.aborted && result.error === null),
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
    (caller) => fleetReader.digest(caller),
    () => fleetReader.context(),
    (projectId) => fleetReader.outsidePullRequests(projectId)
  )

  return { server, registry }
}

/** Resolve configuration before discovery, then refresh it for this connection. */
export async function createFeatureAwareMcpServer(
  config: Config,
  client = buildProjectsOperatorClient(config)
): Promise<McpServer> {
  const cache = createFeatureCache(
    client,
    config.organizationId,
    featureCacheShare(config)
  )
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
