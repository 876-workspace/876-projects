import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  createCaptureState,
  listCaptureStates,
  loadCaptureState,
  saveCaptureState,
} from './capture-state.js'

let stateDirectory: string
const originalStateDirectory = process.env.PROJECTS_CAPTURE_STATE_DIR

beforeEach(async () => {
  stateDirectory = await mkdtemp(join(tmpdir(), '876-capture-state-'))
  process.env.PROJECTS_CAPTURE_STATE_DIR = stateDirectory
})

afterEach(async () => {
  if (originalStateDirectory === undefined)
    delete process.env.PROJECTS_CAPTURE_STATE_DIR
  else process.env.PROJECTS_CAPTURE_STATE_DIR = originalStateDirectory
  await rm(stateDirectory, { recursive: true, force: true })
})

describe('capture runtime state', () => {
  it('stores a protected session state and lists it for recovery', async () => {
    const state = createCaptureState({
      organizationId: 'org_1',
      harness: 'cursor',
      nativeSessionId: 'conversation-1',
      nativeAgentId: 'agent-1',
      localAgentKey: 'agent-1',
      projectsHarnessSessionId: 'hses_1',
      projectId: 'proj_1',
      sourceRef: 'cursor:conversation-1:agent:agent-1',
      startedAt: 1_800_000_000,
    })
    state.transcriptSnapshots.snapshot = {
      path: '/runtime/transcript.jsonl',
      byteSize: 32,
      mtimeMs: 100,
      contentSha256: 'a'.repeat(64),
      capturedAt: 1_800_000_010,
      offset: 32,
      nextChunkIndex: 1,
    }

    await saveCaptureState(state)

    const loaded = await loadCaptureState(
      'org_1',
      'cursor',
      'conversation-1',
      'agent-1',
      'agent-1'
    )
    const crossOrganization = await loadCaptureState(
      'org_2',
      'cursor',
      'conversation-1',
      'agent-1',
      'agent-1'
    )
    const listed = await listCaptureStates()
    const stateName = (await readdir(stateDirectory)).find((name) =>
      name.endsWith('.json')
    )
    expect(stateName).toBeDefined()
    const stateInfo = await stat(join(stateDirectory, stateName!))
    const directoryInfo = await stat(stateDirectory)
    const serialized = JSON.parse(
      await readFile(join(stateDirectory, stateName!), 'utf8')
    )

    expect(loaded?.transcriptSnapshots.snapshot.path).toBe(
      '/runtime/transcript.jsonl'
    )
    expect(loaded?.organizationId).toBe('org_1')
    expect(crossOrganization).toBeNull()
    expect(listed).toHaveLength(1)
    expect(stateInfo.mode & 0o777).toBe(0o600)
    expect(directoryInfo.mode & 0o777).toBe(0o700)
    expect(serialized.transcriptSnapshots.snapshot.path).toBe(
      '/runtime/transcript.jsonl'
    )
  })
})
