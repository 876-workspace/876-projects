import { describe, expect, it } from 'vitest'
import { commandNotAcceptedDetail } from './command-delivery.js'

const command = {
  id: 'dcmd_1',
  status: 'pending',
  createdAt: 1_000,
  expiresAt: 1_090,
  acknowledgedAt: null,
}

describe('commandNotAcceptedDetail', () => {
  it('names the machine and how long the command waited once it expired', () => {
    expect(
      commandNotAcceptedDetail('powerhouse', { ...command, status: 'expired' }, 1_200)
    ).toBe(
      'powerhouse did not accept launch command dcmd_1 within 90s; its daemon may be stopped or unable to reach Projects'
    )
    expect(commandNotAcceptedDetail('powerhouse', command, 1_090)).toContain(
      'within 90s'
    )
  })

  it('says nothing while the command is still in time or was taken', () => {
    expect(commandNotAcceptedDetail('powerhouse', command, 1_050)).toBeNull()
    expect(
      commandNotAcceptedDetail(
        'powerhouse',
        { ...command, status: 'expired', acknowledgedAt: 1_010 },
        1_200
      )
    ).toBeNull()
  })
})
