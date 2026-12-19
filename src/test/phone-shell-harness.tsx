import * as React from 'react'

import { ActionCommandsProvider } from '@/design-system/adaptive/actions/action-commands'
import { PhoneActionsRegistry } from '@/design-system/adaptive/actions/phone-actions'
import { PageChromeProvider } from '@/design-system/adaptive/shell/page-chrome'
import { PhoneTopBar } from '@/design-system/adaptive/shell/phone-top-bar'
import type { TopBarConfigName } from '@/design-system/adaptive/shell/top-bar-config'

/**
 * The phone shell's providers and its one top bar, for tests that check what
 * a page publishes to the bar (actions, back, title). Tests that use it must
 * mock `next/navigation`'s `usePathname`.
 */
export function PhoneShellHarness({
  children,
  config = 'pushed-list',
}: {
  children?: React.ReactNode
  config?: TopBarConfigName
}) {
  return (
    <ActionCommandsProvider>
      <PhoneActionsRegistry>
        <PageChromeProvider>
          {children}
          <PhoneTopBar defaults={{ config, back: null }} />
        </PageChromeProvider>
      </PhoneActionsRegistry>
    </ActionCommandsProvider>
  )
}
