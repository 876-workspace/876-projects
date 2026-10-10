import 'server-only'

import { publishArtifactVersionRoute as POSTImpl } from '../../_lib/handlers'

export const runtime = 'nodejs'

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string; artifactRef: string }> }
) {
  return POSTImpl(request, context)
}
