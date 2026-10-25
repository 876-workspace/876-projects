import type { BrowserCommandContext } from 'vitest/node'
import AxeBuilder from '@axe-core/playwright'
export const postsBrowserCommands = {
  async auditPostComposer({ page }: BrowserCommandContext) {
    const result = await new AxeBuilder({ page })
      .include(['iframe', '[role="dialog"]'])
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    return result.violations.map((item) => ({
      id: item.id,
      impact: item.impact,
      description: item.description,
    }))
  },
}
declare module 'vitest/browser' {
  interface BrowserCommands {
    auditPostComposer(): Promise<
      Array<{
        id: string
        impact: string | null | undefined
        description: string
      }>
    >
  }
}
