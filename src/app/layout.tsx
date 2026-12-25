import type { Metadata, Viewport } from 'next'
import { Geist_Mono, Inter } from 'next/font/google'
import type { ReactNode } from 'react'

import { FirstPaintStyle } from '@/components/ui/components/first-paint-style'
import { ServiceWorkerRegistration } from '@/components/ui/components/service-worker-registration'
import { ThemeProvider } from '@/components/ui/components/theme'
import { ThemeScript } from '@/components/ui/components/theme-script'
import {
  PAGE_BACKGROUND_DARK,
  PAGE_BACKGROUND_LIGHT,
} from '@/components/ui/lib/page-background'
import { EnvironmentScript } from '@/design-system/adaptive/environment/environment-script'
import { Toaster } from '@/design-system/overlays/sonner'
import { InstallPromptCapture } from '@/design-system/adaptive/pwa/install-prompt-capture'
import { UpdatePrompt } from '@/design-system/adaptive/pwa/update-prompt'
import { WebVitalsReporter } from '@/design-system/adaptive/pwa/web-vitals-reporter'
import './globals.css'

const PROJECTS_URL =
  process.env.NEXT_PUBLIC_PROJECTS_URL?.trim() || 'http://localhost:3008'

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  axes: ['opsz'],
})
const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  metadataBase: new URL(PROJECTS_URL),
  applicationName: '876 Projects',
  title: { default: '876 Projects', template: '%s | 876 Projects' },
  description: 'Project and issue tracking for 876 organizations.',
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '876 Projects',
  },
  formatDetection: { telephone: false },
  icons: {
    apple: '/pwa/apple-touch-icon.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: PAGE_BACKGROUND_LIGHT },
    { media: '(prefers-color-scheme: dark)', color: PAGE_BACKGROUND_DARK },
  ],
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${geistMono.variable}`}
    >
      <head>
        <FirstPaintStyle
          light={PAGE_BACKGROUND_LIGHT}
          dark={PAGE_BACKGROUND_DARK}
        />
        <ThemeScript />
        <EnvironmentScript />
      </head>
      <body className="antialiased" suppressHydrationWarning>
        <ThemeProvider>{children}</ThemeProvider>
        {/* Ask before an update reloads, and keep typed input when the
            connection drops: the offline banner in the shell says so. */}
        <ServiceWorkerRegistration updateMode="prompt" onlineMode="notify" />
        <UpdatePrompt />
        <InstallPromptCapture />
        <WebVitalsReporter />
        <Toaster />
      </body>
    </html>
  )
}
