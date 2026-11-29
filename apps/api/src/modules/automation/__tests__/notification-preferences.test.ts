import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenantsMod, repository } = vi.hoisted(() => ({
  tenantsMod: { resolveTenant: vi.fn() },
  repository: {
    findDisabledKinds: vi.fn(),
    findUsersDisabling: vi.fn(),
    saveDisabledKinds: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../notification-preferences.repository.js', () => repository)

const service = await import('../notification-preferences.service.js')
const { updateNotificationPreferencesBodySchema } = await import(
  '../notification-preferences.schemas.js'
)

beforeEach(() => {
  vi.clearAllMocks()
  tenantsMod.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  repository.findDisabledKinds.mockResolvedValue([])
})

describe('notification preferences', () => {
  it('reads every kind enabled by default', async () => {
    const result = await service.getNotificationPreferences('org_1', 'usr_ada')
    expect(result.data?.kinds.length).toBeGreaterThan(5)
    expect(result.data?.kinds.every((k) => k.enabled)).toBe(true)
  })

  it('merges updates into the stored disabled kinds', async () => {
    repository.findDisabledKinds.mockResolvedValue(['merged-old', 'code.merged'])
    const result = await service.updateNotificationPreferences(
      'org_1',
      'usr_ada',
      { kinds: { mention: false, 'code.merged': true } }
    )
    expect(repository.saveDisabledKinds).toHaveBeenCalledWith(
      'ten_1',
      'usr_ada',
      ['merged-old', 'mention'],
      expect.any(String),
      expect.any(BigInt)
    )
    expect(result.data?.kinds.find((k) => k.kind === 'mention')?.enabled).toBe(
      false
    )
    expect(
      result.data?.kinds.find((k) => k.kind === 'code.merged')?.enabled
    ).toBe(true)
  })

  it('rejects unknown kinds and empty updates', () => {
    expect(
      updateNotificationPreferencesBodySchema.safeParse({
        kinds: { nope: false },
      }).success
    ).toBe(false)
    expect(
      updateNotificationPreferencesBodySchema.safeParse({ kinds: {} }).success
    ).toBe(false)
  })

  it('filters a batch of recipients with one query', async () => {
    repository.findUsersDisabling.mockResolvedValue(['usr_bob'])
    const enabled = await service.filterEnabledRecipients(
      'ten_1',
      'mention',
      ['usr_ada', 'usr_bob', 'usr_ada']
    )
    expect(enabled).toEqual(['usr_ada'])
    expect(repository.findUsersDisabling).toHaveBeenCalledTimes(1)
    expect(await service.filterEnabledRecipients('ten_1', 'mention', [])).toEqual(
      []
    )
  })
})
