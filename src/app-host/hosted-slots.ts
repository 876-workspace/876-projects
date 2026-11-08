import {
  hostedNavigation,
  hostedPages,
  hostedProjectTabs,
} from '@/app-host/extensions'
import { validateHostedSlots } from './extension-registry'

/** The validated web extension slots; empty in Community. */
export const hostedSlots = validateHostedSlots({
  pages: hostedPages,
  navigation: hostedNavigation,
  projectTabs: hostedProjectTabs,
})
