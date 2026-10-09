import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { CaptureState } from './capture-state'
import type { CaptureHookEvent } from './types'

/** Fresh harness events prove presence; replay/recovery does not. */
export async function refreshSessionPresence(
  client: ProjectsOperatorClient,
  state: CaptureState,
  event: CaptureHookEvent,
  userId?: string,
  now = Math.floor(Date.now() / 1000)
) {
  if (state.sessionEnded || event.metadata.recovery === true || now - (state.lastPresenceAt ?? 0) < 20)
    return { refreshed: false, error: null }
  const result = await client.delivery.captureRuntime.createOrResumeSession(state.organizationId, {
    projectId: state.projectId,
    ...(userId ? { userId } : {}),
    harnessKey: state.harness,
    externalSessionId: state.localAgentKey ? `${state.nativeSessionId}:${state.localAgentKey}` : state.nativeSessionId,
    sourceRef: state.sourceRef,
    parentSessionId: state.parentProjectsHarnessSessionId,
    clientName: '876-projects-capture',
    clientVersion: '1',
  })
  if (result.error) return { refreshed: false, error: result.error }
  state.lastPresenceAt = now
  return { refreshed: true, error: null }
}
