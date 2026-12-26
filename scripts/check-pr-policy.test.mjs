import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkPrPolicy } from './check-pr-policy.mjs'

const pr = {
  title: 'feat(projects): derive runtime presence',
  body: '## Summary\nTracks runtime presence.\n\nIssues: PROJ-123\n\n## Verification\n| Check | Result |\n| ----- | ------ |\n| Unit tests | Pass |',
  head: { ref: 'feature/PROJ-123-runtime' },
  base: { ref: 'main' },
  additions: 20,
  deletions: 2,
  labels: [],
}

test('accepts standard metadata with an Issue key in the body and branch', () => {
  assert.equal(checkPrPolicy(pr, []).valid, true)
})

test('rejects nonconventional titles, Issue keys in titles and missing body sections', () => {
  const result = checkPrPolicy({ ...pr, title: 'Fix ABC-123', body: '' }, [])
  assert.equal(result.valid, false)
  assert.equal(result.errors.length, 5)
})

test('requires an Issue reference or a reason for having none', () => {
  const withLine = (line) =>
    checkPrPolicy(
      { ...pr, body: `## Summary\nText\n\n${line}\n## Verification\nTests` },
      []
    )
  for (const line of [
    'Issues: CRM-308',
    '**Issues:** CRM-308, INV-680',
    'Issue: `CRM-308`',
    'Issues: none, typo fix',
  ])
    assert.equal(withLine(line).valid, true, line)
  for (const line of ['', 'Issues:', 'Issues: none', 'See CRM-308'])
    assert.equal(withLine(line).issueReferenced, false, line)
})

test('requires reviewed integration delivery for multiple large domains', () => {
  const files = Array.from({ length: 50 }, (_, index) => ({
    filename: `apps/domain-${index % 3}/${index}.ts`,
  }))
  const large = { ...pr, additions: 10000 }
  assert.equal(checkPrPolicy(large, files).valid, false)
  assert.equal(
    checkPrPolicy({ ...large, base: { ref: 'feature/integration' } }, files)
      .valid,
    true
  )
  assert.equal(
    checkPrPolicy({ ...large, labels: [{ name: 'integration-pr' }] }, files)
      .valid,
    true
  )
  assert.equal(
    checkPrPolicy(
      {
        ...large,
        head: { ref: 'develop' },
        labels: [{ name: 'integration-pr' }],
      },
      files
    ).valid,
    true
  )
})

test('flags orphaned lockfile churn', () => {
  assert.equal(
    checkPrPolicy(pr, [{ filename: 'pnpm-lock.yaml' }]).warnings.length,
    1
  )
})
