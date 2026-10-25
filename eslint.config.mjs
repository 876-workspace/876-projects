import { defineConfig, globalIgnores } from 'eslint/config'
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypeScript from 'eslint-config-next/typescript'
import { generatedIgnores } from './eslint.ignores.mjs'
import deliveryOutcome from './scripts/eslint-delivery-outcome.mjs'
import { typesafetyRules } from './eslint.typesafety.mjs'

const VISUAL_MESSAGE =
  'Projects presentation is Projects-owned: use the local design system at src/design-system instead of shared 876 visual primitives. See docs/projects-visual-boundary.md.'

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypeScript,
  ...typesafetyRules,
  {
    files: [
      'src/**/*.{ts,tsx}',
      'sdk/src/**/*.ts',
      'mcp/src/**/*.ts',
      'cli/src/**/*.ts',
    ],
    ignores: ['**/*.test.*', '**/__tests__/**'],
    plugins: { 'delivery-outcome': deliveryOutcome },
    rules: { 'delivery-outcome/run-outcome': 'error' },
  },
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
            {
              name: '@/components/ui/components/app-error',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/badge',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/button',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/card',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/checkbox',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/data-table-skeleton',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/detail-card',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/dialog',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/empty',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/form-row',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/input',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/label',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/list-detail-shell',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/native-select',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/page',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/segment-error',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/settings-hub',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/sheet',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/status-filter-heading',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/switch',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/table',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/tabs',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/textarea',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/topbar-search',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/resource-toolbar',
              message: VISUAL_MESSAGE,
            },
            // Type-only: the shapes cross the boundary, the rendering does not.
            {
              name: '@/components/ui/components/app-switcher',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/org-switcher',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/components/ui/components/sidebar-user-menu',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/projects/project-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/projects/labels-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/layouts/layout-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/layouts/layout-renderer',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/custom-modules/record-list',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/custom-modules/record-summary',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/custom-modules/record-status-badge',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/custom-modules/custom-module-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/custom-modules/status-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/custom-modules/dashboard-widget',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/automation/blueprint-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/automation/automation-rule-editor',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/automation/automation-rule-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/automation/automation-run-table',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/automation/notification-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/templates/template-list',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/templates/template-summary',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/templates/template-preview-table',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/templates/instantiate-options',
              allowTypeImports: true,
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/metrics-summary-panel',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/integration-client-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/integration-scope-picker',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/one-time-secret',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/webhook-endpoint-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/webhook-event-picker',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/webhook-delivery-table',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/import-job-list',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/import-preview-table',
              message: VISUAL_MESSAGE,
            },
            {
              name: '@/features/platform/unmapped-fields-table',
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
