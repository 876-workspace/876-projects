'use client'

/** Chromium's `beforeinstallprompt` event, which TypeScript's DOM lib lacks. */
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let captured: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

/**
 * Holds Chromium's install prompt for later. Called once from the root
 * layout, so the event is kept even when it fires before Home renders.
 */
export function captureInstallPrompt(): () => void {
  const onPrompt = (event: Event) => {
    event.preventDefault()
    captured = event as BeforeInstallPromptEvent
    notify()
  }
  const onInstalled = () => {
    captured = null
    notify()
  }
  window.addEventListener('beforeinstallprompt', onPrompt)
  window.addEventListener('appinstalled', onInstalled)
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt)
    window.removeEventListener('appinstalled', onInstalled)
  }
}

export function subscribeToInstallPrompt(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

export function installPrompt(): BeforeInstallPromptEvent | null {
  return captured
}

/** Shows the browser's own install dialog; the event can be used once. */
export async function promptInstall(): Promise<'accepted' | 'dismissed'> {
  const event = captured
  if (!event) return 'dismissed'
  captured = null
  notify()
  await event.prompt()
  return (await event.userChoice).outcome
}
