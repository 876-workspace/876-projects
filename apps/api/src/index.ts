import './configuration/startup.js'
import { createApp } from './application.js'
import { initializeProviders } from './providers/index.js'

initializeProviders()
export default createApp()
