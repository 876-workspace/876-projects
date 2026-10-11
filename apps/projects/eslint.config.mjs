import { defineConfig, globalIgnores } from 'eslint/config'
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypeScript from 'eslint-config-next/typescript'
import { generatedIgnores } from '../../eslint.ignores.mjs'
import { typesafetyRules } from '../../eslint.typesafety.mjs'

const VISUAL_MESSAGE =
  'Projects presentation is Projects-owned: use the local design system at src/design-system instead of shared 876 visual primitives. See docs/projects-visual-boundary.md.'

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypeScript,
  ...typesafetyRules,
  globalIgnores(generatedIgnores),
  {
    // New Projects presentation code must not reach back into shared 876
    // visual primitives. Test files are excluded: they mock and assert
    // against whatever the code under test uses.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: '@876/ui/app-error', message: VISUAL_MESSAGE },
            { name: '@876/ui/badge', message: VISUAL_MESSAGE },
            { name: '@876/ui/button', message: VISUAL_MESSAGE },
            { name: '@876/ui/card', message: VISUAL_MESSAGE },
            { name: '@876/ui/checkbox', message: VISUAL_MESSAGE },
            { name: '@876/ui/data-table-skeleton', message: VISUAL_MESSAGE },
            { name: '@876/ui/detail-card', message: VISUAL_MESSAGE },
            { name: '@876/ui/dialog', message: VISUAL_MESSAGE },
            { name: '@876/ui/empty', message: VISUAL_MESSAGE },
            { name: '@876/ui/form-row', message: VISUAL_MESSAGE },
            { name: '@876/ui/input', message: VISUAL_MESSAGE },
            { name: '@876/ui/label', message: VISUAL_MESSAGE },
            { name: '@876/ui/list-detail-shell', message: VISUAL_MESSAGE },
            { name: '@876/ui/native-select', message: VISUAL_MESSAGE },
            { name: '@876/ui/page', message: VISUAL_MESSAGE },
            { name: '@876/ui/segment-error', message: VISUAL_MESSAGE },
            { name: '@876/ui/settings-hub', message: VISUAL_MESSAGE },
            { name: '@876/ui/sheet', message: VISUAL_MESSAGE },
            { name: '@876/ui/status-filter-heading', message: VISUAL_MESSAGE },
            { name: '@876/ui/switch', message: VISUAL_MESSAGE },
            { name: '@876/ui/table', message: VISUAL_MESSAGE },
            { name: '@876/ui/tabs', message: VISUAL_MESSAGE },
            { name: '@876/ui/textarea', message: VISUAL_MESSAGE },
            { name: '@876/ui/topbar-search', message: VISUAL_MESSAGE },
            { name: '@876/ui/resource-toolbar', message: VISUAL_MESSAGE },
            // Type-only: the shapes cross the boundary, the rendering does not.
            {
              name: '@876/ui/app-switcher',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/ui/org-switcher',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/ui/sidebar-user-menu',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/project-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/labels-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/layouts/layout-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/layouts/layout-renderer',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/custom-modules/record-list',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/custom-modules/record-summary',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/custom-modules/record-status-badge',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/custom-modules/custom-module-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/custom-modules/status-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/custom-modules/dashboard-widget',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/automation/blueprint-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/automation/automation-rule-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/automation/automation-rule-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/automation/automation-run-table',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/automation/notification-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/templates/template-list',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/templates/template-summary',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/templates/template-preview-table',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/templates/instantiate-options',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/metrics-summary-panel',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/integration-client-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/integration-scope-picker',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/one-time-secret',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/webhook-endpoint-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/webhook-event-picker',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/webhook-delivery-table',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/import-job-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/import-preview-table',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@876/projects-ui/platform/unmapped-fields-table',
              message: VISUAL_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    // Approved infrastructure: behavior the redesign intentionally keeps
    // sharing. Every entry here is documented in
    // docs/projects-visual-boundary.md; do not extend without updating it.
    files: [
      'src/features/projects/components/record-summary.tsx',
      'src/design-system/overlays/projects-sheet.tsx',
      'src/design-system/overlays/projects-dialog.tsx',
      'src/design-system/overlays/projects-popover.tsx',
      'src/design-system/primitives/projects-menu.tsx',
      'src/features/projects/components/issue-comments.tsx',
      'src/features/projects/components/issue-form.tsx',
      'src/features/projects/components/phase-comments.tsx',
      'src/features/projects/components/gantt-view.tsx',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
])
