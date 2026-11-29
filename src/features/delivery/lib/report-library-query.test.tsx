import { expect, it } from 'vitest'
import {
  reportLibraryHref,
  resolveReportLibraryQuery,
} from './report-library-query.js'

it('uses inclusive UTC dates and bounded summaries', () => {
  const result = resolveReportLibraryQuery({
    from: '2026-10-01',
    to: '2026-10-02',
    kind: 'implementation',
    q: ' retries ',
  })
  expect(result.success).toBe(true)
  if (!result.success) return
  expect(result.data.submittedFrom).toBe(Date.UTC(2026, 9, 1) / 1000)
  expect(result.data.submittedTo).toBe(Date.UTC(2026, 9, 3) / 1000 - 1)
  expect(result.data.limit).toBe(50)
  expect(result.data.q).toBe('retries')
})
it('rejects invalid catalog values, duplicate filters and reversed dates', () => {
  expect(resolveReportLibraryQuery({ kind: 'invented' }).success).toBe(false)
  expect(
    resolveReportLibraryQuery({ role: ['reviewer', 'implementer'] }).success
  ).toBe(false)
  expect(
    resolveReportLibraryQuery({ from: '2026-10-03', to: '2026-10-02' }).success
  ).toBe(false)
})
it('ignores empty controls and preserves unknown historical model keys', () => {
  const result = resolveReportLibraryQuery({
    q: ' ',
    kind: '',
    modelKey: 'retired-model',
  })
  expect(result.success).toBe(true)
  if (result.success) expect(result.data.modelKey).toBe('retired-model')
})
it('preserves filters while replacing and clearing the cursor', () => {
  const raw = { q: 'failure & retry', result: 'failed', startingAfter: 'old' }
  const url = new URL(reportLibraryHref(raw, 'new'), 'https://example.test')
  expect(url.searchParams.get('q')).toBe(raw.q)
  expect(url.searchParams.get('startingAfter')).toBe('new')
  expect(reportLibraryHref(raw)).not.toContain('startingAfter')
})

it('preserves provider and route drill-down filters', () => {
  expect(
    resolveReportLibraryQuery({
      modelProviderKey: 'openai',
      routeKey: 'direct',
    })
  ).toMatchObject({
    success: true,
    data: { modelProviderKey: 'openai', routeKey: 'direct', limit: 50 },
  })
})
