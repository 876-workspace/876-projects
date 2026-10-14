import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const core = JSON.parse(
  readFileSync(
    resolve(root, 'packages/projects/src/guidance/core-source.json'),
    'utf8'
  )
)
const measure = (text) => ({
  words: text.trim().split(/\s+/).length,
  utf8Bytes: Buffer.byteLength(text),
  estimatedTokens: Math.ceil(Buffer.byteLength(text) / 4),
})
const original = measure(
  readFileSync(resolve(root, '.agents/rules/876-projects-mcp.md'), 'utf8')
)
const candidate = measure(
  [core.coreMarkdown, core.serverInstructions, core.managedBlock].join('\n')
)
console.log(
  JSON.stringify(
    {
      method:
        'UTF-8 bytes / 4 is a token estimate, not model-tokenizer evidence',
      legacyGuide: original,
      candidateAlwaysLoaded: candidate,
      estimateReduction:
        1 - candidate.estimatedTokens / original.estimatedTokens,
      requiredCards:
        'Measure separately from live resolver output; maximum 600 words for direct implementation.',
      toolListing:
        'Measure actual initialize/listTools output per harness; no prompts or transcripts.',
      complianceWindows: {
        liveObservedRate: null,
        taskSyncRate: null,
        completionWithEvidenceRate: null,
      },
      rollout: 'shadow',
      cutoverReady: false,
      remainingGate:
        'Primary-harness canary cohorts and real compliance windows; local word/token estimates do not establish non-inferiority.',
    },
    null,
    2
  )
)
