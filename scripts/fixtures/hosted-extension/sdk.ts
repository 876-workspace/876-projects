import { registerExtensionResources } from '@876/projects/extensions'
import { FIXTURE_MARKER } from './marker'

/** SDK slot: a private resource on `client.extensions.fixture`. */
registerExtensionResources({
  fixture: () => ({ marker: () => FIXTURE_MARKER }),
})
