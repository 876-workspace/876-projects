'use client'

import { InstallHintCard } from '@/design-system/adaptive/pwa/install-hint'
import { OfflineBannerView } from '@/design-system/adaptive/pwa/offline-banner'
import { showUpdateToast } from '@/design-system/adaptive/pwa/update-prompt'
import { Button } from '@/design-system/primitives/button'

/**
 * Phase 7: the install card for Chromium and iOS Safari, the offline banner
 * in both states and the update toast, each without the conditions that
 * show them in Projects (a second visit, a dropped connection, a waiting
 * worker).
 */
export function PwaSection() {
  return (
    <section
      aria-labelledby="gallery-pwa"
      data-slot="gallery-pwa"
      className="flex flex-col gap-(--console-page-gap)"
    >
      <h2 id="gallery-pwa" className="text-heading text-fg">
        Install, update and offline
      </h2>
      <InstallHintCard
        platform="android"
        onInstall={() => {}}
        onDismiss={() => {}}
      />
      <InstallHintCard platform="ios" onDismiss={() => {}} />
      <OfflineBannerView online={false} onRefresh={() => {}} />
      <OfflineBannerView online onRefresh={() => {}} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => showUpdateToast({ dirty: false, onReload: () => {} })}
        >
          Show update toast
        </Button>
        <Button
          variant="outline"
          onClick={() => showUpdateToast({ dirty: true, onReload: () => {} })}
        >
          Show update toast with unsaved edits
        </Button>
      </div>
    </section>
  )
}
