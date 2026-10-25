import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'

export type CachedCapturePolicy = {
  transcriptCapture: 'off' | 'metadata-only' | 'redacted' | 'raw-restricted'
  traceCapture: 'off' | 'lifecycle' | 'tool-metadata' | 'full-redacted'
  captureMainAgent: boolean
  captureSubagents: boolean
  captureToolPayloads: boolean
}

export type TranscriptSnapshotState = {
  path: string
  byteSize: number
  mtimeMs: number
  contentSha256: string | null
  capturedAt: number
  offset: number
  nextChunkIndex: number
}

export type CaptureState = {
  version: 1
  organizationId: string
  harness: string
  nativeSessionId: string
  nativeAgentId: string | null
  localAgentKey: string | null
  projectsHarnessSessionId: string
  lastPresenceAt?: number
  projectId: string | null
  startedAt: number
  parentProjectsHarnessSessionId: string | null
  sourceRef: string
  runId: string | null
  executionId: string | null
  policy: CachedCapturePolicy | null
  policyFetchedAt: number | null
  transcriptSnapshots: Record<string, TranscriptSnapshotState>
  trace: {
    eventCount: number
    startedAt: number | null
    endedAt: number | null
    uploadedSha256: string | null
    uploadedAt: number | null
    incomplete: boolean
    uploadedOffset: number
    nextChunkIndex: number
  }
  sessionEnded: boolean
  updatedAt: number
}

function stateDirectory() {
  return (
    process.env.PROJECTS_CAPTURE_STATE_DIR?.trim() ||
    join(homedir(), '.876', 'runtime', 'capture')
  )
}

function stateKey(
  organizationId: string,
  harness: string,
  nativeSessionId: string,
  localAgentKey = 'main'
) {
  return createHash('sha256')
    .update(
      `${organizationId}\0${harness}\0${nativeSessionId}\0${localAgentKey}`
    )
    .digest('hex')
}

export function traceBundlePath(state: CaptureState) {
  const key = stateKey(
    state.organizationId,
    state.harness,
    state.nativeSessionId,
    state.localAgentKey ?? 'main'
  )
  return join(stateDirectory(), 'traces', `${key}.ndjson`)
}

async function ensureStateDirectory() {
  const directory = stateDirectory()
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await mkdir(join(directory, 'traces'), { recursive: true, mode: 0o700 })
  return directory
}

export async function listCaptureStates(): Promise<CaptureState[]> {
  const directory = await ensureStateDirectory()
  const names = await readdir(directory)
  const states: CaptureState[] = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const parsed: unknown = JSON.parse(
      await readFile(join(directory, name), 'utf8')
    )
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
    const state = parsed as CaptureState
    if (
      state.version === 1 &&
      typeof state.harness === 'string' &&
      typeof state.nativeSessionId === 'string' &&
      typeof state.projectsHarnessSessionId === 'string'
    )
      states.push(state)
  }
  return states
}

export async function loadCaptureState(
  organizationId: string,
  harness: string,
  nativeSessionId: string,
  nativeAgentId?: string,
  localAgentKey = nativeAgentId ?? 'main'
): Promise<CaptureState | null> {
  const directory = await ensureStateDirectory()
  const name = `${stateKey(organizationId, harness, nativeSessionId, localAgentKey)}.json`
  try {
    const text = await readFile(join(directory, name), 'utf8')
    const parsed = JSON.parse(text) as CaptureState
    if (
      parsed.version !== 1 ||
      parsed.organizationId !== organizationId ||
      parsed.harness !== harness ||
      parsed.nativeSessionId !== nativeSessionId ||
      parsed.nativeAgentId !== (nativeAgentId ?? null) ||
      (parsed.localAgentKey ?? parsed.nativeAgentId ?? 'main') !== localAgentKey
    )
      return null
    return parsed
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    )
      return null
    throw error
  }
}

export async function saveCaptureState(state: CaptureState): Promise<void> {
  const directory = await ensureStateDirectory()
  const name = `${stateKey(
    state.organizationId,
    state.harness,
    state.nativeSessionId,
    state.localAgentKey ?? 'main'
  )}.json`
  const target = join(directory, name)
  const temporary = `${target}.${process.pid}.tmp`
  const serialized = JSON.stringify({
    ...state,
    updatedAt: Math.floor(Date.now() / 1000),
  })
  try {
    await writeFile(temporary, serialized, {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx',
    })
    await rename(temporary, target)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}

export function createCaptureState(input: {
  organizationId: string
  harness: string
  nativeSessionId: string
  nativeAgentId?: string
  localAgentKey?: string | null
  projectsHarnessSessionId: string
  projectId?: string | null
  startedAt?: number
  parentProjectsHarnessSessionId?: string | null
  sourceRef: string
  runId?: string | null
  executionId?: string | null
}): CaptureState {
  return {
    version: 1,
    organizationId: input.organizationId,
    harness: input.harness,
    nativeSessionId: input.nativeSessionId,
    nativeAgentId: input.nativeAgentId ?? null,
    localAgentKey: input.localAgentKey ?? input.nativeAgentId ?? null,
    projectsHarnessSessionId: input.projectsHarnessSessionId,
    projectId: input.projectId ?? null,
    startedAt: input.startedAt ?? Math.floor(Date.now() / 1000),
    parentProjectsHarnessSessionId:
      input.parentProjectsHarnessSessionId ?? null,
    sourceRef: input.sourceRef,
    runId: input.runId ?? null,
    executionId: input.executionId ?? null,
    policy: null,
    policyFetchedAt: null,
    transcriptSnapshots: {},
    trace: {
      eventCount: 0,
      startedAt: input.startedAt ?? Math.floor(Date.now() / 1000),
      endedAt: null,
      uploadedSha256: null,
      uploadedAt: null,
      incomplete: false,
      uploadedOffset: 0,
      nextChunkIndex: 0,
    },
    sessionEnded: false,
    updatedAt: Math.floor(Date.now() / 1000),
  }
}

export function transcriptPathKey(path: string) {
  return createHash('sha256').update(path).digest('hex')
}
