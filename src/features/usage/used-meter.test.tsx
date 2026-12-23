// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { usedTone } from '@876/projects/contracts'
import { afterEach, expect, it } from 'vitest'
import { USAGE_FIXTURES } from './usage-fixtures'
import { UsageRing } from './usage-ring'
import { UsedMeter } from './used-meter'

afterEach(cleanup)

it.each([
  [69, 'info'],
  [70, 'warning'],
  [90, 'warning'],
  [91, 'negative'],
  [100, 'negative'],
])(
  'gives %i%% used the same %s tone in the meter and the ring',
  (percent, tone) => {
    const { container } = render(
      <>
        <UsedMeter
          usedPercent={percent}
          tone={usedTone(percent)}
          label="Used"
        />
        <UsageRing
          summary={{
            ...USAGE_FIXTURES.claudeOnTrack,
            ring: {
              ...USAGE_FIXTURES.claudeOnTrack.ring,
              percent,
              tone: usedTone(percent),
            },
          }}
        />
      </>
    )
    const tones = [...container.querySelectorAll('[data-tone]')].map((node) =>
      node.getAttribute('data-tone')
    )
    expect(tones).toEqual([tone, tone])
  }
)
