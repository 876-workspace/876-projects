import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from '../config'
import { executionRoleSchema } from '@876/projects/contracts'
import { runtimeSelectionInputSchema } from '@876/projects/ai-execution-runtime'

export type ProcessRegistrationClient = {
  delivery: {
    sessions: Pick<
      ProjectsOperatorClient['delivery']['sessions'],
      'createOrResume'
    >
    executions: Pick<
      ProjectsOperatorClient['delivery']['executions'],
      'create' | 'retrieve' | 'update'
    >
    runs: Pick<ProjectsOperatorClient['delivery']['runs'], 'retrieve'>
  }
}

/** Register only when the host supplies a real Run and exact harness identity. */
export async function registerProcessExecution(
  client: ProcessRegistrationClient,
  config: Config,
  env: NodeJS.ProcessEnv
) {
  if (env.PROJECTS_EXECUTION_ID || env.PROJECTS_HARNESS_SESSION_ID) return env
  const runId = env.PROJECTS_RUN_ID?.trim()
  const harnessKey = env.PROJECTS_HARNESS_KEY?.trim()
  if (!runId || !harnessKey) return env
  const role = executionRoleSchema.parse(
    env.PROJECTS_EXECUTION_ROLE ?? 'implementer'
  )
  const runtime = env.PROJECTS_RUNTIME_SELECTION
    ? runtimeSelectionInputSchema.parse(
        JSON.parse(env.PROJECTS_RUNTIME_SELECTION)
      )
    : undefined
  const options = { signal: AbortSignal.timeout(5000) }
  const run = await client.delivery.runs.retrieve(
    config.organizationId,
    runId,
    options
  )
  if (run.error) throw new Error('Run registration unavailable')
  const sourceRef =
    env.PROJECTS_PROCESS_SOURCE_REF ??
    `process:${harnessKey}:${process.pid}:${Date.now()}`
  const session = await client.delivery.sessions.createOrResume(
    config.organizationId,
    {
      projectId: run.data.projectId,
      harnessKey,
      harnessVersion: env.PROJECTS_HARNESS_VERSION ?? null,
      sourceRef,
      externalSessionId: env.PROJECTS_EXTERNAL_SESSION_ID ?? null,
    },
    options
  )
  if (session.error) throw new Error('Session registration unavailable')
  const execution = await client.delivery.executions.create(
    config.organizationId,
    run.data.id,
    {
      sourceRef,
      harnessSessionId: session.data.id,
      harnessKey,
      harnessVersion: env.PROJECTS_HARNESS_VERSION ?? null,
      rawModelIdentifier: env.PROJECTS_MODEL_IDENTIFIER ?? null,
      routeKey: env.PROJECTS_ROUTE_KEY ?? null,
      parentExecutionId: env.PROJECTS_PARENT_EXECUTION_ID ?? null,
      role,
      ...(runtime ? { runtime } : {}),
    },
    options
  )
  if (execution.error) throw new Error('Execution registration unavailable')
  if (execution.data.status === 'queued') {
    const started = await client.delivery.executions.update(
      config.organizationId,
      execution.data.id,
      {
        status: 'running',
        startedAt: Math.floor(Date.now() / 1000),
      },
      options
    )
    if (started.error) throw new Error('Execution start unavailable')
  } else if (execution.data.status !== 'running')
    throw new Error('Execution is already terminal')
  return {
    ...env,
    PROJECTS_EXECUTION_ID: execution.data.id,
    PROJECTS_HARNESS_SESSION_ID: session.data.id,
    PROJECTS_PROJECT_ID: run.data.projectId,
  }
}

export async function finishProcessExecution(
  client: ProcessRegistrationClient,
  config: Config,
  env: NodeJS.ProcessEnv,
  exitCode: number
) {
  if (!env.PROJECTS_EXECUTION_ID || !env.PROJECTS_HARNESS_SESSION_ID) return
  const options = { signal: AbortSignal.timeout(5000) }
  const execution = await client.delivery.executions.retrieve(
    config.organizationId,
    env.PROJECTS_EXECUTION_ID,
    options
  )
  if (execution.error) throw new Error('Execution exit unavailable')
  if (
    execution.data.harnessSessionId !== env.PROJECTS_HARNESS_SESSION_ID ||
    execution.data.runId !== env.PROJECTS_RUN_ID
  )
    return
  if (execution.data.status !== 'running') return
  const result = await client.delivery.executions.update(
    config.organizationId,
    execution.data.id,
    {
      status: exitCode === 0 ? 'completed' : 'failed',
      exitCode,
      finishedAt: Math.floor(Date.now() / 1000),
      terminationReason: 'process-exit',
    },
    options
  )
  if (result.error) throw new Error('Execution exit unavailable')
}
