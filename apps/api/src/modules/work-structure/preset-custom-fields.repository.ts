import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import type { WorkStructurePreset } from './presets.js'

export async function seedPresetCustomFields(
  tx: Pick<
    Prisma.TransactionClient,
    'workItemType' | 'customField' | 'customFieldOnType'
  >,
  tenantId: string,
  fields: WorkStructurePreset['customFields'],
  timestamp: bigint
) {
  for (const { workItemTypeKey, ...item } of fields) {
    const type = workItemTypeKey
      ? await tx.workItemType.findFirst({
          where: { tenantId, key: workItemTypeKey, archivedAt: null },
          select: { id: true },
        })
      : null
    // Never broaden a scoped field into an organization-wide field.
    if (workItemTypeKey && !type) continue

    const id = generateId('customField')
    const created = await tx.customField.createMany({
      data: {
        id,
        tenantId,
        ...item,
        required: false,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      skipDuplicates: true,
    })
    // Write the scope only for a new field. An existing reserved key can
    // refer to a workspace edit or archive whose scope must be preserved.
    if (created.count && type)
      await tx.customFieldOnType.create({
        data: { tenantId, fieldId: id, typeId: type.id },
      })
  }
}
