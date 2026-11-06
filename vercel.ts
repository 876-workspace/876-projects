// Both Vercel projects build from the repository root.
// Set PROJECTS_DEPLOY_TARGET=api only on 876-projects-api.
const api = process.env.PROJECTS_DEPLOY_TARGET === 'api'

export const config = api
  ? {
      framework: 'express',
      buildCommand: 'pnpm build:api:deployment',
      crons: [
        {
          path: '/internal/cycles/schedule',
          schedule: '0 * * * *',
        },
        {
          path: '/internal/delivery/reconcile',
          schedule: '0 9 * * *',
        },
        {
          path: '/internal/software/binding-health',
          schedule: '0 10 * * *',
        },
        {
          path: '/internal/reconciliation/drain',
          schedule: '0 9 * * *',
        },
        {
          path: '/internal/automation/drain',
          schedule: '0 6 * * *',
        },
        {
          path: '/internal/teams/group-bindings/reconcile',
          schedule: '0 11 * * *',
        },
        {
          path: '/internal/docs/teamspaces/reconcile',
          schedule: '15 11 * * *',
        },
        {
          path: '/internal/github/webhooks/process',
          schedule: '0 7 * * *',
        },
        {
          path: '/internal/github/webhooks/retention',
          schedule: '30 7 * * *',
        },
        {
          path: '/internal/agent-artifact-retention',
          schedule: '0 8 * * *',
        },
        {
          path: '/internal/updates/reminders',
          schedule: '0 8 * * *',
        },
      ],
    }
  : { framework: 'nextjs', buildCommand: 'pnpm build:next' }
