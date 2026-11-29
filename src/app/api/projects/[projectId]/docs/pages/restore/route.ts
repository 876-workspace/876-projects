import 'server-only'

import { handleBulkDocsActionRoute } from '@/features/docs/docs-bulk-server'

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return handleBulkDocsActionRoute('restore', request, context)
}
