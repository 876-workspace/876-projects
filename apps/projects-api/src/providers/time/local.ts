import type { TimeProvider } from './types.js'
// Projects already owns time entries, timers and timesheets in its database.
export const timeLocal: TimeProvider = { kind: 'local' }
