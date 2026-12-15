import { describe, expect, it } from 'vitest'
import { account, NOW, reading } from './fleet-fixtures'
import {
  accountLimits,
  accountSummary,
  limitRow,
  readyNowLine,
} from './usage-model'
import { usedTone } from '@876/projects/contracts'

const TZ = 'UTC'

describe('usage model', () => {
  it('colours a meter by how much is used, never by what is left', () => {
    expect(usedTone(null)).toBe('neutral')
    expect(usedTone(69)).toBe('neutral')
    expect(usedTone(70)).toBe('warning')
    expect(usedTone(90)).toBe('warning')
    expect(usedTone(91)).toBe('negative')
  })

  it('gives a spent limit one status and when it opens', () => {
    const spent = reading({
      usedPercent: 100,
      state: 'exhausted',
      resetsAt: NOW + 1800,
    })
    const row = limitRow(account({ windows: [spent] }), spent, NOW, TZ)
    expect(row).toMatchObject({
      usedPercent: 100,
      status: 'limit-reached',
      statusLabel: 'Limit reached',
      meterTone: 'negative',
      detail: 'Opens in 30 min',
    })
  })

  it('drops the old percent once a reset has passed', () => {
    const passed = reading({
      usedPercent: 99,
      observedAt: NOW - 600,
      resetsAt: NOW - 60,
    })
    const row = limitRow(account({ windows: [passed] }), passed, NOW, TZ)
    expect(row.usedPercent).toBeNull()
    expect(row.status).toBe('probably-reset')
  })

  it('puts model limits under the account limits', () => {
    const limits = accountLimits(
      account({
        windows: [
          reading({ scopeModel: 'opus' }),
          reading({ windowKind: 'weekly', windowMinutes: 10080 }),
        ],
      }),
      NOW,
      TZ
    )
    expect(limits.account.map((row) => row.title)).toEqual(['Weekly'])
    expect(limits.models.map((row) => row.title)).toEqual(['opus'])
  })

  it('sums an account up as one state with the most-used limit', () => {
    const summary = accountSummary(
      account({
        windows: [
          reading({ usedPercent: 30 }),
          reading({ windowKind: 'weekly', usedPercent: 80 }),
        ],
      }),
      [],
      NOW,
      TZ
    )
    expect(summary).toMatchObject({
      state: 'ready',
      label: 'Ready',
      usedPercent: 80,
      note: 'updated 1 min ago',
      action: null,
    })
    const unread = accountSummary(
      account({ windows: [reading({ observedAt: NOW - 7200 })] }),
      [],
      NOW,
      TZ
    )
    expect(unread).toMatchObject({
      state: 'not-read',
      note: 'not read for 2 hours',
      action: 'No machine is reading it; start a reader on one that uses it.',
    })
  })

  it('says which accounts are ready, or which opens next', () => {
    expect(
      readyNowLine(
        { harnessKey: 'claude', readyOn: ['Work'], next: null, attention: [] },
        NOW,
        TZ
      )
    ).toEqual({ ready: true, text: 'Ready on Work' })
    expect(
      readyNowLine(
        {
          harnessKey: 'codex',
          readyOn: [],
          next: { account: 'Codex 2', at: NOW + 1500 },
          attention: [],
        },
        NOW,
        TZ
      )
    ).toEqual({ ready: false, text: 'None ready · Codex 2 opens in 25 min' })
  })
})
