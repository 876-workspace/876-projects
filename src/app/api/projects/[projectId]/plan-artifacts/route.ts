import 'server-only'

import {
  createArtifactRoute as POSTImpl,
  listArtifactsRoute as GETImpl,
} from './_lib/handlers.js'

export const runtime = 'nodejs'

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return GETImpl(request, context)
}

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return POSTImpl(request, context)
}
