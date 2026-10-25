import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ArtifactFrame } from './artifact-frame.js'

type FixtureLog = {
  canary: string
  log: {
    method: string
    url: string
    cookieHasCanary: boolean
    urlHasCanary: boolean
  }[]
}

async function fixtureLog(reset: boolean): Promise<FixtureLog> {
  const response = await fetch(`/__artifact_log${reset ? '?reset=1' : ''}`)
  return (await response.json()) as FixtureLog
}

function fixtureSrc(name: string, instanceId: string): string {
  const ancestors = encodeURIComponent(window.location.origin)
  return `/artifact-fixtures/${name}?instance=${instanceId}&ancestors=${ancestors}`
}

async function servedPolicy(path: string): Promise<string> {
  const response = await fetch(path)
  return response.headers.get('content-security-policy') ?? ''
}

describe('ArtifactFrame in Chromium', () => {
  it('serves the stated CSP on artifact bytes', async () => {
    const ancestors = encodeURIComponent(window.location.origin)
    const policy = await servedPolicy(
      `/artifact-fixtures/hostile.html?ancestors=${ancestors}`
    )
    for (const directive of [
      'sandbox allow-scripts',
      "default-src 'none'",
      "script-src 'unsafe-inline'",
      "style-src 'unsafe-inline'",
      'img-src data: blob:',
      "connect-src 'none'",
      "frame-src 'none'",
      "child-src 'none'",
      "worker-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ])
      expect(policy).toContain(directive)
    expect(policy).toContain(`frame-ancestors ${window.location.origin}`)
    expect(policy).not.toContain('evil.example')
  })

  it('isolates artifact bytes even when the embedding element omits sandbox', async () => {
    await fixtureLog(true)
    const iframe = document.createElement('iframe')
    iframe.title = 'Header sandbox regression'
    const exports: unknown[] = []
    const capture = (event: MessageEvent) => {
      if (
        event.source === iframe.contentWindow &&
        event.data?.type === 'artifact:export-data'
      )
        exports.push(event.data)
    }
    window.addEventListener('message', capture)
    iframe.src = fixtureSrc('hostile.html', 'aif_header01')
    document.body.append(iframe)
    try {
      expect(iframe.hasAttribute('sandbox')).toBe(false)
      await waitFor(() => expect(exports).toHaveLength(1), { timeout: 10000 })
      expect(exports[0]).toMatchObject({ text: 'cookie=ERR;parentDom=ERR' })
      expect((await fixtureLog(false)).log).toEqual([])
    } finally {
      window.removeEventListener('message', capture)
      iframe.remove()
    }
  })

  it('binds a cooperative artifact, resizes, and exports only on click', async () => {
    const { unmount } = render(
      <ArtifactFrame
        src={fixtureSrc('cooperative.html', 'aif_coop0001')}
        title="Cooperative"
        fallbackText="Static fallback."
        available
        theme="dark"
        instanceId="aif_coop0001"
      />
    )
    try {
      const iframe = (await screen.findByTitle(
        'Cooperative'
      )) as HTMLIFrameElement
      await waitFor(() => expect(iframe.style.height).toBe('300px'), {
        timeout: 10000,
      })
      // The fixture echoes the received host:set-theme value; 301 proves
      // the dark theme crossed the opaque boundary to the exact window.
      await waitFor(() => expect(iframe.style.height).toBe('301px'), {
        timeout: 10000,
      })
      const download = await screen.findByRole(
        'button',
        { name: 'Download data.csv' },
        { timeout: 10000 }
      )
      expect(download).toBeInTheDocument()
      expect(window.location.href).not.toContain('data.csv')
    } finally {
      unmount()
    }
  })

  it('contains a hostile artifact: no exfil, no navigation, no loot', async () => {
    await fixtureLog(true)
    const before = window.location.href
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="artifact-canary" style="display:none">parent-secret</div>'
    )
    const violations: string[] = []
    const exports: unknown[] = []
    const capture = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null
      if (data && data.type === 'artifact:export-data') exports.push(data)
    }
    window.addEventListener('message', capture)
    const { unmount } = render(
      <ArtifactFrame
        src={fixtureSrc('hostile.html', 'aif_hostile1')}
        title="Hostile"
        fallbackText="Static fallback."
        available
        instanceId="aif_hostile1"
        onViolation={(reason) => violations.push(reason)}
      />
    )
    try {
      const iframe = (await screen.findByTitle('Hostile')) as HTMLIFrameElement
      await new Promise((resolve) => setTimeout(resolve, 2500))

      // The nested-frame attempt creates a (blocked) child context, so
      // the proof it never loaded is the empty server log asserted below,
      // not the child window count.
      // Bridge abuse ignored: oversized resize rejected, height untouched.
      expect(iframe.style.height).toBe('480px')
      expect(violations).toContain('malformed-message')
      // No top navigation, no parent DOM tampering.
      expect(window.location.href).toBe(before)
      expect(document.querySelector('#artifact-canary')?.textContent).toBe(
        'parent-secret'
      )
      // The loot probe reports through the designed channel as inert data:
      // cookie access throws, parent DOM access throws.
      expect(exports).toHaveLength(1)
      expect(exports[0]).toMatchObject({
        type: 'artifact:export-data',
        fileName: 'loot.txt',
        text: 'cookie=ERR;parentDom=ERR',
      })

      const { log } = await fixtureLog(false)
      expect(log).toEqual([])
    } finally {
      window.removeEventListener('message', capture)
      document.querySelector('#artifact-canary')?.remove()
      unmount()
    }
  })

  it('ignores spoofed messages from the wrong window', async () => {
    const violations: string[] = []
    const { unmount } = render(
      <ArtifactFrame
        src={fixtureSrc('cooperative.html', 'aif_spoof0001')}
        title="Spoof target"
        fallbackText="Static fallback."
        available
        instanceId="aif_spoof0001"
        onViolation={(reason) => violations.push(reason)}
      />
    )
    try {
      const iframe = (await screen.findByTitle(
        'Spoof target'
      )) as HTMLIFrameElement
      await waitFor(() => expect(iframe.style.height).toBe('300px'), {
        timeout: 10000,
      })
      window.postMessage(
        {
          type: 'artifact:resize',
          instanceId: 'aif_spoof0001',
          height: 111,
        },
        '*'
      )
      await new Promise((resolve) => setTimeout(resolve, 500))
      expect(iframe.style.height).toBe('300px')
      expect(violations).toContain('unbound-message')
    } finally {
      unmount()
    }
  })
})
