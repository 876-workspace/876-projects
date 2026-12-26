// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

import { usageFigures } from '@/features/usage/usage-figures-fixtures'
import type { TimelineLane } from './timeline-model.js'
import {
  TimelineUsageCard,
  type UsageBySession,
} from './timeline-usage-card.js'

afterEach(cleanup)

const lane = {
  id: 'agex_1',
  execution: {
    canonicalModelKey: null,
    modelKey: null,
    rawModelIdentifier: null,
  },
  modelName: 'Claude Sonnet 5.5',
  modelIconKey: undefined,
  harnessName: 'Claude Code',
  harnessIconKey: null,
  reasoningEffort: 'high',
  routeName: 'native',
  status: 'completed',
  startAt: 1,
} as unknown as TimelineLane

const show = (usage: UsageBySession, startAt: number | null = 1) =>
  act(async () => {
    render(
      <TimelineUsageCard
        lane={{ ...lane, startAt }}
        usage={Promise.resolve(usage)}
        latencyMs={null}
      />
    )
  })

describe('TimelineUsageCard', () => {
  it('shows the selected session with its cache figures, and names a loss as a cost', async () => {
    await show({
      agex_1: usageFigures({
        inputTokens: 13_100,
        cachedInputTokens: 10_000,
        cacheWrite5mTokens: 3_000,
        outputTokens: 500,
        reasoningTokens: 100,
        apiValue: '0.98',
        cacheHitRate: 0.8,
        cacheSavings: '-0.25',
      }),
    })
    expect(screen.getByText('0.98 USD')).toBeVisible()
    expect(screen.getByText('80%')).toBeVisible()
    expect(screen.getByText(/Cache cost:/)).toHaveTextContent('0.25 USD')
    const rows = screen.getAllByRole('row').map((row) => row.textContent)
    expect(rows.slice(1)).toEqual([
      'Input1001%',
      'Cached1000074%',
      'Cache write300022%',
      'Output4003%',
      'Reasoning1001%',
    ])
  })

  it('says why there are no figures', async () => {
    await show(null)
    expect(screen.getByText('Usage could not be loaded.')).toBeVisible()
    cleanup()
    await show({}, null)
    expect(screen.getByText('This session has not started.')).toBeVisible()
    cleanup()
    await show({})
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/runs/executions/agex_1'
    )
  })
})
