import { activeExecutionSummarySchema } from '@876/projects/contracts'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ExecutionIdentity } from './execution-identity'

afterEach(cleanup)
it('preserves the exact runtime model, formats without dashes, and resolves the canonical Codex mark', () => {
  const execution = activeExecutionSummarySchema.parse({
    id: 'e',
    role: 'implementer',
    status: 'running',
    modelKey: 'gpt-6-sol',
    rawModelIdentifier: 'gpt-6.1-sol',
    harnessKey: 'codex',
    routeKey: null,
    startedAt: 1,
    lastActivityAt: 1,
    reportStatus: null,
  })
  const { container } = render(<ExecutionIdentity execution={execution} />)
  expect(screen.getByText('GPT 6.1 Sol')).toBeInTheDocument()
  expect(screen.getByText('Codex')).toBeInTheDocument()
  expect(screen.queryByText('gpt-6.1-sol')).toBeNull()
  expect(
    Array.from(container.querySelectorAll('img')).map((img) =>
      img.getAttribute('src')
    )
  ).toEqual(['/harnesses/codex-cli.svg', '/providers/openai.svg'])
})
it('retains neutral unknown identities and hides presence diagnostics in the primary row', () => {
  const execution = activeExecutionSummarySchema.parse({
    id: 'e',
    role: 'implementer',
    status: 'running',
    modelKey: 'future-x',
    rawModelIdentifier: null,
    harnessKey: 'new-cli',
    routeKey: null,
    startedAt: null,
    lastActivityAt: 1,
    reportStatus: null,
  })
  const { container } = render(<ExecutionIdentity execution={execution} />)
  expect(screen.getByText('Future X')).toBeInTheDocument()
  expect(container.querySelector('img')).toBeNull()
  expect(screen.queryByText('Presence')).toBeNull()
})
