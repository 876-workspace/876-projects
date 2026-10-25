// The dependency-free retry script every offline fallback loads.
//
// Bundled to `public/pwa/offline-recovery.js` by `build-pwa-assets.mjs` and
// precached, so it is available before any application chunk is. The logic
// lives in `the local UI` so it can be unit tested; this file is only the entry
// point esbuild compiles.

import { startOfflineRecovery } from '../apps/projects/src/components/ui/lib/offline-recovery-runtime'

startOfflineRecovery()
