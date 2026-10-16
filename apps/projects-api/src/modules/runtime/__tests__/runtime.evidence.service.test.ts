import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findBindingByExecution: vi.fn(),
  updateBindingIdentity: vi.fn(),
}))

vi.mock('../runtime.repository.js', () => ({
  findBindingByExecution: mocks.findBindingByExecution,
  updateBindingIdentity: mocks.updateBindingIdentity,
}))

const service = await import('../runtime.evidence.service.js')

function bindingRow(overrides = {}) {
  return {
    id: 'rtbind_1',
    endedAt: null,
    hostIdentity: null,
    harnessVersion: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('bindEvidenceIdentity', () => {
  it('pins host and version onto the live binding', async () => {
    mocks.findBindingByExecution.mockResolvedValue(bindingRow())
    const pinned = await service.bindEvidenceIdentity(
      'ten_1',
      'agex_1',
      'host/boot/pid/start',
      '1.4.9'
    )
    expect(pinned).toBe(true)
    expect(mocks.updateBindingIdentity).toHaveBeenCalledWith(
      'ten_1',
      'rtbind_1',
      'host/boot/pid/start',
      '1.4.9'
    )
  })

  it('refuses missing and ended bindings', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    await expect(
      service.bindEvidenceIdentity('ten_1', 'agex_1', 'host', '1.4.9')
    ).resolves.toBe(false)
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ endedAt: 999n })
    )
    await expect(
      service.bindEvidenceIdentity('ten_1', 'agex_1', 'host', '1.4.9')
    ).resolves.toBe(false)
    expect(mocks.updateBindingIdentity).not.toHaveBeenCalled()
  })

  it('refuses when the pinned host changes', async () => {
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ hostIdentity: 'host-a' })
    )
    await expect(
      service.bindEvidenceIdentity('ten_1', 'agex_1', 'host-b', '1.4.9')
    ).resolves.toBe(false)
    expect(mocks.updateBindingIdentity).not.toHaveBeenCalled()
  })
})
