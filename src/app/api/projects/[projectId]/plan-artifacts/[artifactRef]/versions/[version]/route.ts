import 'server-only'

import { resolveArtifactVersionRoute as GETImpl } from '../../../_lib/handlers.js'

export const runtime = 'nodejs'

export async function GET(
  request: Request,
  context: {
    params: Promise<{ projectId: string; artifactRef: string; version: string }>
  }
) {
  return GETImpl(request, context)
}
