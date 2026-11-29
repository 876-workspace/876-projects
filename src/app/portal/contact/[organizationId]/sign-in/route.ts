import { NextRequest, NextResponse } from 'next/server'
import { verifyPortalSignIn } from '@/features/customers/data/portal-actions'
import {
  CONTACT_COOKIE,
  contactPortalClient,
  contactPortalHref,
} from '@/features/customers/data/portal-host'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ organizationId: string }> }
) {
  const { organizationId } = await params
  const path = contactPortalHref(organizationId)
  const token = request.nextUrl.searchParams.get('token')?.trim()
  const result = token
    ? await verifyPortalSignIn(contactPortalClient(), organizationId, token)
    : { status: 'invalid' as const }
  const destination = new URL(path, request.url)
  if (result.status !== 'ok') destination.searchParams.set('link', 'invalid')
  const response = NextResponse.redirect(destination, 303)
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  if (result.status === 'ok') {
    response.cookies.set(CONTACT_COOKIE, result.session.sessionToken, {
      path,
      httpOnly: true,
      secure: request.nextUrl.protocol === 'https:',
      sameSite: 'lax',
      expires: new Date(result.session.expiresAt * 1000),
    })
  }
  return response
}
