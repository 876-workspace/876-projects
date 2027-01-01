import { launchAgentType } from './launch/agent-type.js'
import { parseNativeRef } from '@876/projects/agent-lineage'

import type { AgentSession, Brief } from '@876/projects'

import { describeApiError } from '../api-error.js'
import {
  buildDelegatedHarnessCommand,
  codexMcpServerMissing,
  forwardCodexMcpEnv,
} from '../harnesses/command.js'
import { workerPromptInput } from '../harnesses/worker-prompt-input.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import type { RexClient } from '../runtimes/rex-client.js'
import type { RexLaunch } from '../runtimes/rex-runner.js'
import { writeLaunchRecord } from './launch/launch-record.js'
import { delegationTtlSeconds } from './launch/token.js'
import { configFolderEnv } from './session-artifacts.js'
import { buildChildEnv } from './child-env.js'
import type { DelegationApi } from './delegations.js'
import { nonInteractiveGitEnv } from './git-env.js'
import { buildResumeMetadata, type ResumeMetadata } from './resume.js'
import { buildLaunchPreamble } from './launch/worker-prompt.js'
import { headlessInstallEnv } from './root-sandbox.js'

export function resumeForSession(
  session: AgentSession,
  fallbackCwd: string
): ResumeMetadata | null {
  const raw = session.runtime?.metadata?.resume
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const candidate = raw as Partial<ResumeMetadata>
    if (
      typeof candidate.harness === 'string' &&
      typeof candidate.nativeSessionId === 'string' &&
      typeof candidate.cwd === 'string' &&
      Array.isArray(candidate.command) &&
      candidate.command.length > 0 &&
      candidate.command.every((part) => typeof part === 'string')
    )
      return {
        harness: candidate.harness,
        nativeSessionId: candidate.nativeSessionId,
        cwd: candidate.cwd,
        command: candidate.command,
      }
  }
  const ref = session.nativeRef ? parseNativeRef(session.nativeRef) : null
  return ref ? buildResumeMetadata(ref, fallbackCwd) : null
}

function buildLaunchEnv(
  base: Record<string, string | undefined>,
  injection: Record<string, string>,
  harness: string
): Record<string, string> {
  const result = buildChildEnv(
    nonInteractiveGitEnv(base),
    injection,
    headlessInstallEnv({
      harness: launchHarnessId(harness) ?? 'codex',
      access: 'standard',
    })
  )
  if (result.error) throw new Error(result.error)
  return result.env
}

async function issueResumeToken(
  api: DelegationApi,
  executionId: string,
  parentExecutionId: string | null | undefined
) {
  const ttlSeconds = delegationTtlSeconds(undefined)
  const result = await api.launch.issueDelegationToken(executionId, {
    ttlSeconds,
    ...(parentExecutionId ? { createdByExecutionId: parentExecutionId } : {}),
  })
  if (result.error || !result.data)
    throw new Error(
      result.error
        ? `delegation token issuance failed: ${result.error}`
        : 'delegation token issuance failed.'
    )
  return {
    token: result.data.token,
    // What the daemon renews once it sees the block.
    credential: {
      tokenId: result.data.id,
      ...(parentExecutionId ? { createdByExecutionId: parentExecutionId } : {}),
      ttlSeconds,
      expiresAt: result.data.expiresAt,
    },
  }
}

export async function buildResumeLaunch(input: {
  api: DelegationApi
  session: AgentSession
  resume: ResumeMetadata
  baseEnv: Record<string, string | undefined>
  homeDir: string
  label: string
}): Promise<RexLaunch> {
  const { api, session, resume, baseEnv, homeDir, label } = input
  return await buildLaunch({
    api,
    session,
    harness: resume.harness,
    cwd: resume.cwd,
    command: resume.command,
    baseEnv,
    homeDir,
    label,
  })
}

export async function buildFreshLaunch(input: {
  api: DelegationApi
  session: AgentSession
  briefId: string
  baseEnv: Record<string, string | undefined>
  homeDir: string
  cwd: string
  label: string
}): Promise<RexLaunch> {
  const { api, session, briefId, baseEnv, homeDir, cwd, label } = input
  const briefResult = await api.projects.delivery.briefs.retrieve(
    api.organizationId,
    briefId
  )
  if (briefResult.error) throw new Error(describeApiError(briefResult.error))
  if (!briefResult.data) throw new Error(`Brief ${briefId} was not found.`)
  const brief: Brief = briefResult.data
  const harness =
    launchHarnessId(session.identity.harness.value ?? '') ?? 'codex'
  const command = buildDelegatedHarnessCommand(
    {
      taskId: session.id,
      briefId: brief.id,
      harness,
      model: session.identity.model.value ?? undefined,
      effort: session.identity.reasoningEffort.value ?? undefined,
      access: 'standard',
      cwd,
      timeoutMs: undefined,
    },
    buildLaunchPreamble({
      type: {
        ...launchAgentType({ role: session.identity.role }),
        ...(session.identity.typeName
          ? { name: session.identity.typeName }
          : {}),
      },
      brief,
      cwd,
      includeBriefBody: false,
      harness,
    }),
    { args: [] }
  )
  return await buildLaunch({
    api,
    session,
    harness,
    cwd,
    command,
    briefId: brief.id,
    baseEnv,
    homeDir,
    label,
  })
}

async function buildLaunch(input: {
  api: DelegationApi
  session: AgentSession
  harness: string
  cwd: string
  command: string[]
  briefId?: string
  baseEnv: Record<string, string | undefined>
  homeDir: string
  label: string
}): Promise<RexLaunch> {
  const {
    api,
    session,
    harness,
    cwd,
    command,
    briefId,
    baseEnv,
    homeDir,
    label,
  } = input
  const parentExecutionId = session.parentId ?? undefined
  const { token, credential } = await issueResumeToken(
    api,
    session.id,
    parentExecutionId
  )
  const injection: Record<string, string> = {
    PROJECTS_EXECUTION_ID: session.id,
    PROJECTS_DELEGATION_TOKEN: token,
    PROJECTS_RUN_ID: session.runId,
    ...(briefId ? { PROJECTS_BRIEF_ID: briefId } : {}),
    ...(parentExecutionId
      ? { PROJECTS_PARENT_SESSION: parentExecutionId }
      : {}),
    PROJECTS_ORGANIZATION_ID: api.organizationId,
    ...(api.baseUrl ? { PROJECTS_API_URL: api.baseUrl } : {}),
    ...(session.issueId ? { PROJECTS_ISSUE_ID: session.issueId } : {}),
    INIT_CWD: cwd,
  }
  const env = buildLaunchEnv(baseEnv, injection, harness)
  const forwardedCommand = forwardCodexMcpEnv(
    command,
    Object.keys(injection),
    codexMcpServerMissing(env)
  )
  const launchHarness = launchHarnessId(harness)
  await writeLaunchRecord(homeDir, session.id, {
    cwd,
    harness: launchHarness ?? harness,
    accountRef: null,
    usageAccount: null,
    nativeRef: null,
    installEnv: configFolderEnv(env),
    credential,
  })
  return {
    executionId: session.id,
    label,
    cwd,
    command:
      briefId && launchHarness
        ? await workerPromptInput(forwardedCommand, launchHarness, homeDir)
        : forwardedCommand,
    env,
    homeDir,
  }
}

export async function closeEarlierAttempts(
  client: RexClient,
  executionId: string,
  attemptNumber: number
) {
  const blocks = await client.list().catch(() => [])
  for (const block of blocks) {
    const label = block.label ?? ''
    const attempt =
      label === executionId
        ? 1
        : label.startsWith(`${executionId}#`)
          ? Number(label.slice(executionId.length + 1))
          : null
    if (
      attempt === null ||
      !Number.isInteger(attempt) ||
      attempt >= attemptNumber
    )
      continue
    await client.close(block.block_id).catch(() => {})
  }
}
