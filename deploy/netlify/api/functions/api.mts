import type { Config } from '@netlify/functions'
import { expressFunction } from '../../express-function.mjs'
import app from '../../../../apps/api/dist/index.js'

export default expressFunction(app)

export const config: Config = { path: '/*' }
