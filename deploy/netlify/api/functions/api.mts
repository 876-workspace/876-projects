import type { Config } from '@netlify/functions'
import { expressFunction } from '../../express-function.mjs'
import app from '../../../../dist/server/index.js'

export default expressFunction(app)

export const config: Config = { path: '/*' }
