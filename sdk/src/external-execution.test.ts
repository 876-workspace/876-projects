import { describe, expect, it } from 'vitest'
import { validateSeedCatalog } from './ai-catalog/seed/index.js'
import {
  EXTERNAL_WORKER_DEFAULT_MODELS,
  externalWorkerModel,
  canonicalExternalPullRequest,
  EXTERNAL_WORK_SOURCE_PREFIX,
  readExternalExecutionEvidence,
  recordExternalExecutionSchema,
} from './external-execution.js'

describe('outside work evidence', () => {
  it('normalizes real GitHub PR URLs and rejects aliases, credential stuffing and file paths', () => {
    expect(
      canonicalExternalPullRequest(
        'https://GitHub.com/Org/Repo/pull/123/?tab=files#diff'
      )
    ).toBe('https://github.com/org/repo/pull/123')
    expect(
      canonicalExternalPullRequest(
        'https://github.com@other.example/org/repo/pull/123'
      )
    ).toBeNull()
    expect(
      canonicalExternalPullRequest('https://u:p@github.com/org/repo/pull/123')
    ).toBeNull()
    expect(
      canonicalExternalPullRequest('https://github.com/org/repo/pull/123/files')
    ).toBeNull()
  })

  it('does not display a caller-forged sourceRef as external provenance', () => {
    const pullRequestUrl = 'https://github.com/org/repo/pull/123'
    const sourceRef = EXTERNAL_WORK_SOURCE_PREFIX + pullRequestUrl
    expect(readExternalExecutionEvidence(sourceRef, {})).toBeNull()
    const externalWork = {
      harness: 'claude-duet',
      model: 'Model',
      recordedByUserId: 'usr',
      pullRequestUrl,
    }
    expect(readExternalExecutionEvidence(sourceRef, { externalWork })).toEqual(
      externalWork
    )
    expect(
      readExternalExecutionEvidence(sourceRef, {
        externalWork: {
          ...externalWork,
          pullRequestUrl: 'https://github.com/org/repo/pull/999',
        },
      })
    ).toBeNull()
    expect(
      recordExternalExecutionSchema.safeParse({
        harness: externalWork.harness,
        model: externalWork.model,
        pullRequestUrl,
        reportMarkdown: 'No issue or brief',
      }).success
    ).toBe(false)
  })
})

describe('the model of an outside agent', () => {
  it.each([
    ['claude-duet', undefined, 'claude-opus-5-6'],
    ['claude-duet', 'another-model', 'another-model'],
    ['codex-cloud', undefined, null],
    ['grok-bot', undefined, null],
    ['cloud-agent', undefined, ''],
  ] as const)('%s given %s records %s', (harness, model, recorded) =>
    expect(externalWorkerModel(harness, model)).toBe(recorded)
  )

  it('only knows models that the AI catalogue seed has', () => {
    const known = validateSeedCatalog().harnessModels.map(
      (binding) => binding.modelKey
    )
    for (const model of Object.values(EXTERNAL_WORKER_DEFAULT_MODELS))
      expect(known).toContain(model)
  })
})
