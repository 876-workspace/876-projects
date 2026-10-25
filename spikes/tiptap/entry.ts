// Bundle entry: everything D1 would ship for the Tiptap engine.
export { mountSpikeTiptap } from './editor.js'
export { richDocToTiptap, tiptapToRichDoc } from './convert.js'
export {
  RichdocIds,
  SpikeBlockMeta,
  SpikeCallout,
  SpikeDependency,
  SpikeMermaid,
  SpikeMention,
  SpikeMove,
  SpikeReference,
  SpikeSlash,
} from './nodes.js'
