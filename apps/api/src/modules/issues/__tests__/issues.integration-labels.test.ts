import { beforeEach, describe, expect, it, vi } from 'vitest'

const repo = vi.hoisted(() => ({
  listLabelsForTenant: vi.fn(),
  replaceLabelsForTenant: vi.fn(),
  detachLabelForTenant: vi.fn(),
}))
const collapse = vi.hoisted(() => vi.fn())

vi.mock('../issues.repository.js', () => repo)
vi.mock('../../labels/index.js', () => ({ collapseGroupSelection: collapse }))

import { attachIssueLabelForIntegration } from '../issues.integration.js'

describe('attachIssueLabelForIntegration', () => {
  beforeEach(() => vi.resetAllMocks())

  it('replaces another child of the same group', async () => {
    repo.listLabelsForTenant.mockResolvedValue([{ labelId: 'old' }, { labelId: 'plain' }])
    collapse.mockResolvedValue({ data: ['plain', 'new'], error: null })
    const result = await attachIssueLabelForIntegration('t', 'i', 'new')
    expect(collapse).toHaveBeenCalledWith('t', ['old', 'plain', 'new'], undefined, ['old', 'plain'])
    expect(repo.replaceLabelsForTenant).toHaveBeenCalledWith('t', 'i', ['old'], 'new')
    expect(result).toEqual({ removedLabelIds: ['old'] })
  })

  it('rejects a label group', async () => {
    repo.listLabelsForTenant.mockResolvedValue([])
    collapse.mockResolvedValue({ data: null, error: { message: 'group' } })
    await expect(attachIssueLabelForIntegration('t', 'i', 'grp')).rejects.toThrow('group')
    expect(repo.replaceLabelsForTenant).not.toHaveBeenCalled()
  })
})
