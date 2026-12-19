import express from 'express'
import { requireAuth } from './auth.js'
import { routes } from './routes/index.js'

const app = express()
app.use(express.json())
app.use('/v1', requireAuth, routes)
app.get('/health', (_req, res) => res.json({ ok: true }))

export default app
