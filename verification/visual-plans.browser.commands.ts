import AxeBuilder from '@axe-core/playwright'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { BrowserCommandContext } from 'vitest/node'

export type AxeSummary = {
  id: string
  impact: string | null | undefined
  nodes: string[]
}

export const visualPlansBrowserCommands = {
  /** Screenshot of the whole test document (not just the viewport). */
  async shootDocument({ iframe }: BrowserCommandContext, path: string) {
    await mkdir(dirname(path), { recursive: true })
    // The runner scales the tester iframe to fit its window; shoot at 1:1.
    await iframe.owner().evaluate((frame) => {
      for (
        let node: HTMLElement | null = frame as HTMLElement;
        node && node !== document.body;
        node = node.parentElement
      ) {
        node.style.transform = 'none'
        node.style.overflow = 'visible'
      }
    })
    await iframe.locator('body').screenshot({ path, animations: 'disabled' })
  },
  async emulateMedia(
    { page }: BrowserCommandContext,
    media: 'print' | 'screen'
  ) {
    await page.emulateMedia({ media })
  },
  async auditDocument({ page }: BrowserCommandContext): Promise<AxeSummary[]> {
    const result = await new AxeBuilder({ page })
      .include(['iframe', 'body'])
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    return result.violations.map((item) => ({
      id: item.id,
      impact: item.impact,
      nodes: item.nodes.slice(0, 5).map((node) => node.target.join(' ')),
    }))
  },
}

declare module 'vitest/browser' {
  interface BrowserCommands {
    shootDocument(path: string): Promise<void>
    emulateMedia(media: 'print' | 'screen'): Promise<void>
    auditDocument(): Promise<AxeSummary[]>
  }
}
