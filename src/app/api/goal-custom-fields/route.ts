import type { NextRequest } from 'next/server'

import { createWorkStructureResource } from '@/lib/api/work-structure'
import { goalCustomFieldInputSchema } from '@/types/work-structure'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export function POST(request: NextRequest) {
  return createWorkStructureResource(
    request,
    goalCustomFieldInputSchema,
    (orgId, input) => projects.goals.customFields.create(orgId, input),
    'Enter a valid goal custom field.'
  )
}
