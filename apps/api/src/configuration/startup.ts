import { validateProviderConfiguration } from './providers.js'

// This import runs before the database and provider implementations are loaded.
// Keep startup validation independent of their import-time initialization.
validateProviderConfiguration(process.env)
