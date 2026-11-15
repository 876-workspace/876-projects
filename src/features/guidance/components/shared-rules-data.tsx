import { loadOrganizationSharedRules } from '../load-guidance-data'
import { SharedRulesTable } from './shared-rules-table'

export async function SharedRulesData({
  orgId,
  canEdit,
}: {
  orgId: string
  canEdit: boolean
}) {
  const data = await loadOrganizationSharedRules(orgId)
  return <SharedRulesTable initialData={data} canEdit={canEdit} />
}
