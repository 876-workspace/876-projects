import 'server-only'
import { getHostServices } from './host.js'
/** Storage is reached exclusively through the Projects API provider. */
export const storage = {
  get uploads() {
    return getHostServices().storage.uploads
  },
  get files() {
    return getHostServices().storage.files
  },
  get resourceLinks() {
    return getHostServices().storage.resourceLinks
  },
}
