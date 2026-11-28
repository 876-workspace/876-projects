import {
  hostedNavigation,
  hostedPages,
  hostedProjectTabs,
} from '@/app-host/extensions'
import { validateHostedSlots } from './extension-registry'

/** The validated web extension slots; empty in Community. */
export const hostedSlots = validateHostedSlots({
  pages: hostedPages.filter(
    ({ module }) => module !== 'customers' && module !== 'delivery-library'
  ),
  navigation: hostedNavigation.map((group) => ({
    ...group,
    entries: group.entries.filter(
      ({ href }) => href !== '/x/customers' && href !== '/x/delivery-library'
    ),
  })),
  projectTabs: hostedProjectTabs.filter(({ module }) => module !== 'customers'),
})
