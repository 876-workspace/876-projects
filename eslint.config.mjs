import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import deliveryOutcome from './scripts/eslint-delivery-outcome.mjs'

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: [
      'apps/projects*/src/**/*.{ts,tsx}',
      'packages/projects/src/**/*.{ts,tsx}',
    ],
    ignores: ['**/*.test.*', '**/__tests__/**'],
    plugins: { 'delivery-outcome': deliveryOutcome },
    rules: { 'delivery-outcome/run-outcome': 'error' },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'apps/*/.next/**',
    'apps/*/.open-next/**',
    'apps/*/.wrangler/**',
    'apps/*/public/sw.js',
    'apps/*/public/sw.js.map',
    'packages/*/dist/**',
    'packages/*/node_modules/**',
    'coverage/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
  ]),
])

export default eslintConfig
