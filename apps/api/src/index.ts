import './configuration/startup.js'
import { createApp } from './application.js'
import { initializeProviders } from './providers/index.js'

await initializeProviders()
export default createApp()
