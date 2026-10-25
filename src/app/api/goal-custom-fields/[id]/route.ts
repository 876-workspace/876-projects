import type { NextRequest } from 'next/server'

import {
  deleteWorkStructureResource,
  updateWorkStructureResource,
} from '@/lib/api/work-structure'
import { updateGoalCustomFieldInputSchema } from '@/types/work-structure'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
type Context = { params: Promise<{ id: string }> }

export function PATCH(request: NextRequest, context: Context) {
  return updateWorkStructureResource(
    request,
    context,
    updateGoalCustomFieldInputSchema,
    (orgId, id, input) =>
      projects.goals.customFields.update(orgId, id, input),
    'Enter a valid goal custom field update.'
  )
}

export function DELETE(_request: NextRequest, context: Context) {
  return deleteWorkStructureResource(context, (orgId, id) =>
    projects.goals.customFields.delete(orgId, id)
  )
}
