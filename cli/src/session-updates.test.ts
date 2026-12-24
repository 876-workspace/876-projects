import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { UpdateAgentSessionInput } from '@876/projects'

import {
  flushDueSessionUpdates,
  flushSessionUpdate,
  queueSessionUpdate,
  SessionUpdateRefusedError,
  supersedeSessionUpdate,
} from './session-updates.js'

let home: string
let clock: number
let sent: UpdateAgentSessionInput[]

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'updates-'))
  clock = 1_000_000
  sent = []
})
afterEach(() => rm(home, { recursive: true, force: true }))

const send = async (_id: string, input: UpdateAgentSessionInput) => {
  sent.push(input)
}
const queue = (input: UpdateAgentSessionInput, selfFlush = false) =>
  queueSessionUpdate(
    { homeDir: home, organizationId: 'org_1', selfFlush, now: () => clock },
    'agex_1',
    input,
    send
  )
const activity = (text: string, kind: 'reading' | 'waiting' = 'reading') =>
  ({
    activity: { text, kind, source: 'tool' },
  }) as UpdateAgentSessionInput
const flushDue = () => flushDueSessionUpdates(home, 'org_1', send, clock)

describe('combined session updates', () => {
  it('sends the first of a burst at once and the last one when it is due', async () => {
    for (let i = 0; i < 50; i++) {
      await queue(activity(`file ${i}`))
      clock += 100
    }
    expect(sent).toHaveLength(1)
    expect(await flushDue()).toBe(0)
    clock += 120_000
    expect(await flushDue()).toBe(1)
    expect(sent).toHaveLength(2)
    expect(sent[1]!.activity?.text).toBe('file 49')
    clock += 120_000
    expect(await flushDue()).toBe(0)
  })

  it('posts at most 30 activity lines in an hour of tool calls every 5 s', async () => {
    for (let i = 0; i < 720; i++) {
      await queue(activity(`file ${i}`))
      clock += 5_000
    }
    expect(sent.length).toBeLessThanOrEqual(30)
    expect(sent.length).toBeGreaterThanOrEqual(29)
  })

  it('sends a plan change within 15 s', async () => {
    await queue(activity('start'))
    clock += 1_000
    expect(await queue({ tasks: [{ title: 'a', status: 'done' }] })).toBe(
      'held'
    )
    clock += 14_000
    expect(await flushDue()).toBe(1)
    expect(sent[1]!.tasks).toEqual([{ title: 'a', status: 'done' }])
  })

  it('sends a turn that ends at once', async () => {
    await queue(activity('start'))
    clock += 1_000
    expect(await queue(activity('Waiting', 'waiting'))).toBe('sent')
  })

  it('repeats the same line only often enough to show progress', async () => {
    await queue(activity('same'))
    clock += 90_000
    expect(await queue(activity('same'))).toBe('skipped')
    // The API calls a session stuck after five minutes without a sign of work.
    clock += 30_000
    expect(await queue(activity('same'))).toBe('sent')
  })

  it('sends what is held before the session ends', async () => {
    await queue(activity('start'))
    await queue({ tasks: [{ title: 'a', status: 'done' }] })
    expect(await flushSessionUpdate(home, 'agex_1', send, clock)).toBe(true)
    expect(sent[1]!.tasks).toHaveLength(1)
    expect(await flushSessionUpdate(home, 'agex_1', send, clock)).toBe(false)
  })

  it('keeps an update whose sender was killed midway and sends it later', async () => {
    await expect(
      queueSessionUpdate(
        { homeDir: home, organizationId: 'org_1', now: () => clock },
        'agex_1',
        { title: 'x' },
        // A process that dies here never settles; a throw leaves the same file.
        async () => {
          throw new Error('killed')
        }
      )
    ).rejects.toThrow('killed')
    clock += 15_000
    expect(await flushDue()).toBe(1)
    expect(sent).toEqual([{ title: 'x' }])
  })

  it('drops what the server refuses', async () => {
    await expect(
      queueSessionUpdate(
        { homeDir: home, organizationId: 'org_1', now: () => clock },
        'agex_1',
        { title: 'x' },
        async () => {
          throw new SessionUpdateRefusedError('ended')
        }
      )
    ).rejects.toThrow('ended')
    clock += 60_000
    expect(await flushDue()).toBe(0)
  })

  it('never lets an older held plan follow a newer one', async () => {
    await queue(activity('start'))
    await queue({ tasks: [{ title: 'old', status: 'pending' }] })
    await supersedeSessionUpdate(home, 'agex_1', ['tasks'])
    clock += 60_000
    expect(await flushDue()).toBe(0)
  })

  it('leaves another organization and scoped-token updates to their own hooks', async () => {
    await queue(activity('start'), true)
    await queue(activity('next'), true)
    clock += 120_000
    expect(await flushDue()).toBe(0)
    expect(await flushDueSessionUpdates(home, 'org_2', send, clock)).toBe(0)
    expect(await queue(activity('later'), true)).toBe('sent')
  })
})
