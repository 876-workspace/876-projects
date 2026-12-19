import { Router } from 'express'
import { requirePermission, validateBody } from '../auth.js'

const createProjectSchema = { name: 'string' }

export const projectsRouter = Router()
projectsRouter.use(requirePermission('projects.view'))
projectsRouter
  .route('/')
  .get((_req, res) => res.json([]))
  .post(validateBody(createProjectSchema), (_req, res) => res.json({}))
projectsRouter.delete('/:projectId', (_req, res) => res.status(204).end())
