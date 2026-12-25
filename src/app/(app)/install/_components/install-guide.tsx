'use client'

import { useEffect, useRef, useState } from 'react'
import { ActionButton } from '@/design-system/primitives/action-button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

type Platform = 'ios' | 'android' | 'desktop'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
}

declare global {
  interface Navigator {
    standalone?: boolean
  }

  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent
  }
}

const PLATFORM_ORDER: Platform[] = ['ios', 'android', 'desktop']

function platformFor(userAgent: string): Platform {
  if (/iPad|iPhone|iPod/.test(userAgent)) return 'ios'
  if (/Android/.test(userAgent)) return 'android'
  return 'desktop'
}

export function InstallGuide() {
  const promptEvent = useRef<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)
  const [canPrompt, setCanPrompt] = useState(false)
  const [prompting, setPrompting] = useState(false)
  const [platformOrder, setPlatformOrder] = useState(PLATFORM_ORDER)

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator && navigator.standalone === true)
    const installedFrame = window.requestAnimationFrame(() => {
      setInstalled(standalone)
      setPlatformOrder((order) => {
        const current = platformFor(navigator.userAgent)
        return [current, ...order.filter((platform) => platform !== current)]
      })
    })

    const promptForInstall = (event: BeforeInstallPromptEvent) => {
      event.preventDefault()
      promptEvent.current = event
      setCanPrompt(true)
    }

    window.addEventListener('beforeinstallprompt', promptForInstall)
    return () => {
      window.cancelAnimationFrame(installedFrame)
      window.removeEventListener('beforeinstallprompt', promptForInstall)
    }
  }, [])

  async function install() {
    const event = promptEvent.current
    if (!event) return

    setPrompting(true)
    try {
      await event.prompt()
    } finally {
      promptEvent.current = null
      setCanPrompt(false)
      setPrompting(false)
    }
  }

  if (installed) {
    return (
      <p role="status" className="text-fg text-small">
        876 Projects is installed.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {canPrompt ? (
        <div>
          <ActionButton busy={prompting} onClick={() => void install()}>
            Install
          </ActionButton>
        </div>
      ) : null}
      {platformOrder.map((platform) => (
        <PlatformInstructions key={platform} platform={platform} />
      ))}
      <section>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              After you install
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="text-fg-muted text-small flex list-disc flex-col gap-2 pl-5">
              <li>Opens without browser chrome.</li>
              <li>Keeps you signed in.</li>
              <li>Opens a /i/&lt;ref&gt; link straight to that issue.</li>
            </ul>
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

function PlatformInstructions({ platform }: { platform: Platform }) {
  if (platform === 'ios') {
    return (
      <section>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              iPhone / iPad (Safari)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="text-fg-muted text-small flex list-decimal flex-col gap-2 pl-5">
              <li>
                Open 876 Projects in Safari; Chrome on iOS cannot install a web
                app.
              </li>
              <li>Tap Share.</li>
              <li>
                Tap <em>Add to Home Screen</em>, then Add.
              </li>
            </ol>
          </CardContent>
        </Card>
      </section>
    )
  }

  if (platform === 'android') {
    return (
      <section>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Android (Chrome)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="text-fg-muted text-small flex list-decimal flex-col gap-2 pl-5">
              <li>Open the ⋮ menu.</li>
              <li>
                Tap <em>Add to Home screen</em> or <em>Install app</em>.
              </li>
              <li>Tap Install.</li>
            </ol>
          </CardContent>
        </Card>
      </section>
    )
  }

  return (
    <section>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Desktop (Chrome / Edge)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="text-fg-muted text-small flex list-decimal flex-col gap-2 pl-5">
            <li>
              Click the install icon in the address bar, or open the ⋮ menu.
            </li>
            <li>
              Click <em>Install 876 Projects</em>.
            </li>
          </ol>
        </CardContent>
      </Card>
    </section>
  )
}
