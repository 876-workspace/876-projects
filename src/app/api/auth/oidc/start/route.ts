import { NextResponse, type NextRequest } from 'next/server'

import { isOidcAuth } from '@/lib/configuration'
import { startOidcSignIn } from '@/lib/auth/oidc'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  if (!isOidcAuth())
    return NextResponse.json(
      {
        data: null,
        error: { code: 'projects/not-found', message: 'Not found.' },
      },
      { status: 404 }
    )
  return startOidcSignIn(request)
}
