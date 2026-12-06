import { describe, expect, it } from 'vitest'
import {
  clockFromText,
  faceStatusText,
  faceTime,
  identityLine,
  quotaResetLabel,
  shortDuration,
  shortName,
  storedEndFace,
} from './row-face'

const NOW = 1_800_000_000

describe('faceStatusText', () => {
  it('pairs a reason only with Stopped or Waiting on you', () => {
    expect(faceStatusText('Stopped', 'out of quota', '9:15 PM')).toBe(
      'Stopped: out of quota (resets 9:15 PM)'
    )
    expect(faceStatusText('Stopped', 'out of quota')).toBe(
      'Stopped: out of quota'
    )
    expect(faceStatusText('Waiting on you', 'out of quota', null)).toBe(
      'Waiting on you: out of quota'
    )
    expect(faceStatusText('Stopped', 'crashed', '9:15 PM')).toBe(
      'Stopped: crashed'
    )
    expect(faceStatusText('Done', 'crashed')).toBe('Done')
    expect(faceStatusText('Working', null)).toBe('Working')
  })
})

describe('faceTime', () => {
  const row = { startedAt: NOW - 1260, finishedAt: NOW - 1260, lastActivityAt: 0 }
  it('says ended N ago for ended rows, never "0 min"', () => {
    expect(faceTime(row, 'Stopped', NOW)).toBe('ended 21m ago')
    expect(faceTime(row, 'Done', NOW)).toBe('ended 21m ago')
    expect(faceTime(row, 'Stopped', NOW)).not.toMatch(/0 min/)
  })
  it('says running for N for live rows', () => {
    expect(faceTime({ ...row, finishedAt: null }, 'Working', NOW)).toBe(
      'running for 21m'
    )
    expect(
      faceTime({ ...row, startedAt: NOW - 12, finishedAt: null }, 'Working', NOW)
    ).toBe('running for 12s')
  })
  it('formats durations compactly', () => {
    expect(shortDuration(0)).toBe('0s')
    expect(shortDuration(3600)).toBe('1h')
    expect(shortDuration(3900)).toBe('1h 5m')
    expect(shortDuration(2 * 86400 + 4 * 3600)).toBe('2d 4h')
  })
})

describe('quota reset', () => {
  const raw =
    "You've hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro) or try again at 9:15 PM."
  it('lifts only the clock time out of provider text', () => {
    expect(clockFromText(raw)).toBe('9:15 PM')
    expect(clockFromText('resets at 7pm')).toBe('7:00 PM')
    expect(clockFromText('no time here')).toBeNull()
  })
  it('prefers the daemon-recorded reset, in the viewer time zone', () => {
    const execution = {
      runtime: {
        provider: 'codex',
        authority: 'projects',
        accessMode: null,
        metadata: { endFace: { reason: 'out of quota', resetsAt: NOW + 3600 } },
      },
      endReason: { reason: 'usage-limit' as const, detail: raw },
    }
    expect(storedEndFace(execution)).toEqual({
      reason: 'out of quota',
      resetsAt: NOW + 3600,
    })
    expect(quotaResetLabel(execution, NOW, { timeZone: 'UTC' })).toBe(
      new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'UTC',
      }).format(new Date((NOW + 3600) * 1000))
    )
  })
  it('drops a reset that has passed and falls back to the raw clock time', () => {
    expect(
      quotaResetLabel(
        { runtime: null, endReason: { reason: 'usage-limit', detail: raw } },
        NOW,
        { routeResetAt: NOW - 10 }
      )
    ).toBeNull()
    expect(
      quotaResetLabel(
        { runtime: null, endReason: { reason: 'usage-limit', detail: raw } },
        NOW
      )
    ).toBe('9:15 PM')
  })
  it('ignores an unknown stored reason', () => {
    expect(
      storedEndFace({
        runtime: {
          provider: 'codex',
          authority: 'projects',
          accessMode: null,
          metadata: { endFace: { reason: 'You hit https://x.y' } },
        },
      })
    ).toBeNull()
  })
})

describe('shortName', () => {
  it.each([
    ['Phase 2: Session lifetime follows policy', 'Session lifetime follows policy'],
    ['2a. Session lifetime follows policy', 'Session lifetime follows policy'],
    [
      'Implement PROJ-214: one display standard for live view rows. The full spec is be',
      'One display standard for live view rows',
    ],
    ['PROJ-12: fix login', 'Fix login'],
    ['Session lifetime follows policy', 'Session lifetime follows policy'],
  ])('%s → %s', (title, name) => {
    expect(shortName(title)).toBe(name)
  })
  it('caps a long name at a word', () => {
    const name = shortName(
      'Make every live view row follow one display standard across cards and lists everywhere'
    )
    expect(name.length).toBeLessThanOrEqual(61)
    expect(name.endsWith('…')).toBe(true)
  })
})

describe('identityLine', () => {
  it('returns model and effort only, never harness text', () => {
    expect(
      identityLine({ modelName: 'Claude Sonnet 5.5', reasoning: 'High' })
    ).toBe('Claude Sonnet 5.5 · High')
    expect(
      identityLine({ modelName: 'GPT 6.2 Sol', reasoning: null })
    ).toBe('GPT 6.2 Sol')
    expect(identityLine({ modelName: null, reasoning: 'Medium' })).toBe(
      'Medium'
    )
    expect(identityLine({ modelName: null, reasoning: null })).toBe('')
  })
})
