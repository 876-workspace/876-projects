import type { BrowserCommandContext } from 'vitest/node'

type RequestSummary = { conditional: boolean; cacheControl: string | undefined }
const requests = new Map<string, RequestSummary[]>()
const offlineSessions = new Set<string>()

export const liveBrowserCommands = {
  async interceptLive(
    { page, sessionId }: BrowserCommandContext,
    body: string,
    holdFirst: boolean
  ) {
    requests.set(sessionId, [])
    await page.route('**/api/delivery/active-scopes?**', async (route) => {
      const headers = route.request().headers()
      const calls = requests.get(sessionId)!
      calls.push({
        conditional: 'if-none-match' in headers,
        cacheControl: headers['cache-control'],
      })
      if (holdFirst && calls.length === 1) return
      if (offlineSessions.has(sessionId)) {
        await route.abort('internetdisconnected')
        return
      }
      await route.fulfill({
        status: 200,
        body,
        contentType: 'application/json',
        headers: { etag: '"browser-live"', 'x-server-time': '1000' },
      })
    })
  },
  async liveRequests({ sessionId }: BrowserCommandContext) {
    return requests.get(sessionId) ?? []
  },
  async resetLive({ page, context, sessionId }: BrowserCommandContext) {
    await context.setOffline(false)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    requests.delete(sessionId)
    offlineSessions.delete(sessionId)
  },
  async offlineLive({ sessionId }: BrowserCommandContext, offline: boolean) {
    if (offline) offlineSessions.add(sessionId)
    else offlineSessions.delete(sessionId)
  },
  async freezeLive({ page, context }: BrowserCommandContext) {
    if (context.browser()?.browserType().name() !== 'chromium') return false
    const cdp = await context.newCDPSession(page)
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
    await new Promise((resolve) => setTimeout(resolve, 5000))
    await cdp.send('Page.setWebLifecycleState', { state: 'active' })
    await cdp.detach()
    return true
  },
}

declare module 'vitest/browser' {
  interface BrowserCommands {
    interceptLive(body: string, holdFirst: boolean): Promise<void>
    liveRequests(): Promise<RequestSummary[]>
    resetLive(): Promise<void>
    offlineLive(offline: boolean): Promise<void>
    freezeLive(): Promise<boolean>
  }
}
