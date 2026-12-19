import 'server-only'

import { cookies, headers } from 'next/headers'

import { ENV_SIZE_COOKIE, isSizeClass, type InitialEnvironment } from './types'

const PHONE_USER_AGENT = /iPhone|Android.+Mobile|Mobile Safari/i
const TOUCH_USER_AGENT = /iPad|Android/i

/**
 * The server's best guess of the visitor's environment, so the first HTML is
 * already right for phones (D03). The cookie written by the environment
 * script wins; otherwise client hints and the user agent decide. Reading
 * cookies and headers makes the route dynamic, so call this only from routes
 * that already are (the authenticated layout and the dev gallery).
 */
export async function resolveInitialEnvironment(): Promise<InitialEnvironment> {
  const saved = (await cookies()).get(ENV_SIZE_COOKIE)?.value
  const h = await headers()
  const ua = h.get('user-agent') ?? ''
  const phone = h.get('sec-ch-ua-mobile') === '?1' || PHONE_USER_AGENT.test(ua)
  const size = isSizeClass(saved) ? saved : phone ? 'compact' : 'expanded'
  const input = phone || TOUCH_USER_AGENT.test(ua) ? 'touch' : 'pointer'
  return { size, input }
}
