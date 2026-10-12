import {
  activeExecutionSummarySchema,
  type ActiveExecutionSummary,
} from '@876/projects/contracts'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ExecutionIdentity } from './execution-identity'

afterEach(cleanup)

function makeExecution(
  overrides: Record<string, unknown> = {}
): ActiveExecutionSummary {
  return activeExecutionSummarySchema.parse({
    id: 'exec-1',
    role: 'implementer',
    status: 'running',
    modelKey: null,
    rawModelIdentifier: null,
    harnessKey: null,
    routeKey: null,
    startedAt: null,
    lastActivityAt: 1000,
    reportStatus: null,
    ...overrides,
  })
}

function imageSources(container: HTMLElement): (string | null)[] {
  return Array.from(container.querySelectorAll('img')).map((img) =>
    img.getAttribute('src')
  )
}

describe('ExecutionIdentity', () => {
  it('keeps the reported variant ahead of a broader projected model name', () => {
    render(
      <ExecutionIdentity
        execution={makeExecution({
          modelKey: 'gpt-6-luna',
          rawModelIdentifier: 'GPT-6.1 Luna',
          modelName: 'GPT-6 Luna',
        })}
      />
    )
    expect(screen.getByText('GPT-6.1 Luna')).toBeInTheDocument()
  })

  it('leads with the catalogue model icon and shows the harness separately', () => {
    const { container } = render(
      <ExecutionIdentity
        execution={makeExecution({
          modelKey: 'claude-sonnet-5-5',
          modelName: 'Claude Sonnet 5.5',
          modelIconKey: 'providers/anthropic',
          harnessKey: 'cline',
          harnessName: 'Cline',
          harnessIconKey: 'harnesses/cline',
          rawReasoningEffort: 'High',
        })}
      />
    )
    expect(imageSources(container)).toEqual([
      '/providers/anthropic.svg',
      '/harnesses/cline.svg',
    ])
    expect(screen.getByText('Claude Sonnet 5.5')).toBeInTheDocument()
    expect(screen.getByText(/High/)).toBeInTheDocument()
    expect(screen.getByText(/Cline/)).toBeInTheDocument()
  })

  it('falls back to resolver icon keys when the API projects none', () => {
    const { container } = render(
      <ExecutionIdentity
        execution={makeExecution({
          modelKey: 'gpt-6-sol',
          harnessKey: 'codex-cli',
        })}
      />
    )
    expect(imageSources(container)).toEqual([
      '/providers/openai.svg',
      '/harnesses/codex-cli.svg',
    ])
    expect(screen.getByText('GPT-6 Sol')).toBeInTheDocument()
  })

  it('renders initials for unknown model and harness without dropping the row', () => {
    const { container } = render(
      <ExecutionIdentity
        execution={makeExecution({
          modelKey: 'future-x',
          modelName: 'Future X',
          harnessKey: 'new-cli',
          harnessName: 'New CLI',
        })}
      />
    )
    expect(imageSources(container)).toEqual([])
    expect(screen.getByText('FX')).toBeInTheDocument()
    expect(screen.getByText('NC')).toBeInTheDocument()
    expect(screen.getByText('Future X')).toBeInTheDocument()
  })

  it('keeps model primary and harness secondary in detailed mode', () => {
    const { container } = render(
      <ExecutionIdentity
        detailed
        execution={makeExecution({
          modelKey: 'gpt-6-sol',
          modelName: 'GPT-6 Sol',
          modelIconKey: 'providers/openai',
          harnessKey: 'codex-cli',
          harnessName: 'Codex CLI',
          harnessIconKey: 'harnesses/codex-cli',
          runtimeConfiguration: {
            model: { modelKey: 'gpt-6-sol', rawIdentifier: 'gpt-6-sol' },
            harness: { harnessKey: 'codex-cli', version: '0.50.0' },
            route: { routeKey: null, rawProfile: null },
            options: [],
          },
          presence: {
            state: 'live',
            basis: 'lease',
            lastActivityAt: 1000,
            ageSeconds: 3,
            expiresAt: 1090,
          },
        })}
      />
    )
    expect(imageSources(container)).toEqual([
      '/providers/openai.svg',
      '/harnesses/codex-cli.svg',
    ])
    expect(screen.getByText('Version')).toBeInTheDocument()
    expect(screen.getByText('0.50.0')).toBeInTheDocument()
    expect(screen.getByText('Raw model')).toBeInTheDocument()
    expect(screen.getByText('gpt-6-sol')).toBeInTheDocument()
    expect(screen.getByText(/live/)).toBeInTheDocument()
  })
})
