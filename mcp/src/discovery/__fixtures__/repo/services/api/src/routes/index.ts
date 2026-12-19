import { Router } from 'express'
import { createIssuesRouter } from './issues.routes.js'
import { projectsRouter } from './projects.routes.js'

export const routes = Router()
routes.use('/issues', createIssuesRouter())
routes.use('/projects', projectsRouter)
