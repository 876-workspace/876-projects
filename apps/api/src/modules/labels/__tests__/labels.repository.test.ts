import { expect, it, vi } from 'vitest'

const prisma = vi.hoisted(() => ({ label: { delete: vi.fn() } }))
vi.mock('../../../db/index.js', () => ({ prisma }))

import { hardDelete } from '../labels.repository.js'

it('constrains the delete to the caller tenant and label ID in the same query', async () => {
  prisma.label.delete.mockResolvedValue({ id: 'lbl_1', tenantId: 'tnt_1' })

  await hardDelete('tnt_1', 'lbl_1')

  expect(prisma.label.delete).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId_id: { tenantId: 'tnt_1', id: 'lbl_1' } },
  })
})
