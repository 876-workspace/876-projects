import path from 'node:path'

import { withSentryConfig } from '@sentry/nextjs'
import type { NextConfig } from 'next'
import { devResourceHosts } from './scripts/dev-preview.mjs'

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
]

const previewDevOrigins = devResourceHosts()
const nextConfig: NextConfig = {
  env: { NEXT_TELEMETRY_DISABLED: '1' },
  reactCompiler: true,
  typescript: {
    ignoreBuildErrors: process.env.NEXT_SKIP_BUILD_TYPECHECK === '1',
  },
  productionBrowserSourceMaps: false,
  allowedDevOrigins: previewDevOrigins,
  outputFileTracingRoot: path.join(__dirname),
  async redirects() {
    return [
      { source: '/delivery', destination: '/runs', permanent: true },
      {
        source: '/delivery/runs/:runId',
        destination: '/runs/:runId',
        permanent: true,
      },
      {
        source: '/delivery/:path*',
        destination: '/runs/:path*',
        permanent: true,
      },
      {
        source: '/reports/delivery',
        destination: '/reports/runs',
        permanent: true,
      },
      {
        source: '/reports/delivery/:path*',
        destination: '/reports/runs/:path*',
        permanent: true,
      },
      {
        source: '/issues/:issueRef/delivery',
        destination: '/issues/:issueRef/runs',
        permanent: true,
      },
    ]
  },
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self'",
          },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ]
  },
  transpilePackages: ['@876/projects'],
  serverExternalPackages: ['@sentry/nextjs', '@sentry/core'],
  // `pnpm dev:web` and `pnpm build` run webpack, which resolves the `.js`
  // import specifiers used in source (extensionAlias below).
  webpack(config) {
    config.resolve.conditionNames = [
      'projects-source',
      ...config.resolve.conditionNames,
    ]
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js'],
      '.mjs': ['.mts', '.mjs'],
      '.cjs': ['.cts', '.cjs'],
    }
    return config
  },
  experimental: {
    preloadEntriesOnStart: false,
    webpackMemoryOptimizations: true,
    webpackBuildWorker: true,
    optimizePackageImports: [
      'zod',
      '@base-ui/react',
      '@heroicons/react',
      'lucide-react',
    ],
    serverActions: {
      allowedOrigins: [
        'localhost:3007',
        '127.0.0.1:3007',
        ...previewDevOrigins,
      ],
    },
  },
}

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: '/monitoring',
  sourcemaps: { disable: true },
  // Workers initialize Sentry at the fetch boundary and report through
  // Next.js onRequestError. Avoid injecting the Node SDK into server routes.
  webpack: {
    autoInstrumentServerFunctions: false,
    autoInstrumentMiddleware: false,
    autoInstrumentAppDirectory: false,
  },
})
