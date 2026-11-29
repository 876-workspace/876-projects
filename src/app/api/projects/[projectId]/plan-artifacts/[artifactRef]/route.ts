import 'server-only'

import {
  destroyArtifactRoute as DELETEImpl,
  retrieveArtifactRoute as GETImpl,
} from '../_lib/handlers.js'

export const runtime = 'nodejs'

type Context = {
  params: Promise<{ projectId: string; artifactRef: string }>
}

export async function GET(request: Request, context: Context) {
  return GETImpl(request, context)
}

export async function DELETE(request: Request, context: Context) {
  return DELETEImpl(request, context)
}
