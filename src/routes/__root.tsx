import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { createIsomorphicFn, createServerFn } from '@tanstack/react-start'
import { useEffect } from 'react'

import TanStackQueryDevtools from '../integrations/tanstack-query/devtools'

import appCss from '../styles.css?url'
import { RouteProgressBar } from '#/components/route-progress-bar'
import { Toaster } from '#/components/ui/sonner'
import { TooltipProvider } from '#/components/ui/tooltip'
import {
  invalidateClientAuth,
  resolveClientAuth,
  syncClientAuth,
} from '#/lib/client-auth'
import { ConvexAuthProvider } from '#/lib/convex-auth'
import { getToken } from '#/lib/auth-server'
import { SPLASH_SCREENS } from '#/lib/splash-screens'
import { appearanceScript, syncAppearance } from '#/lib/use-theme'

import type { ConvexQueryClient } from '@convex-dev/react-query'
import type { QueryClient } from '@tanstack/react-query'

interface MyRouterContext {
  queryClient: QueryClient
  convexQueryClient: ConvexQueryClient
}

/** Keep font discovery in the document head so it can start alongside the
 * stylesheet instead of waiting for CSS parsing on mobile connections. */
const FONT_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Manrope:wght@400;500;600;700;800&display=swap'

const getAuth = createServerFn({ method: 'GET' }).handler(
  async () => (await getToken()) ?? null,
)

/**
 * SSR asks the server. Client navigations trust the Better Auth session the
 * page already holds, or a settled unauthenticated state from SSR, so route
 * changes don't stall on redundant network checks.
 */
const loadAuth = createIsomorphicFn()
  .server(async () => {
    const token = await getAuth()
    return { isAuthenticated: !!token, token }
  })
  .client(() => resolveClientAuth(() => getAuth()))

export const Route = createRootRouteWithContext<MyRouterContext>()({
  beforeLoad: async (ctx) => {
    const auth = await loadAuth()
    if (auth.token) {
      ctx.context.convexQueryClient.serverHttpClient?.setAuth(auth.token)
    }
    return auth
  },
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      {
        name: 'theme-color',
        content: '#031e35',
      },
      {
        name: 'mobile-web-app-capable',
        content: 'yes',
      },
      {
        name: 'apple-mobile-web-app-capable',
        content: 'yes',
      },
      {
        name: 'apple-mobile-web-app-title',
        content: 'Misi',
      },
      {
        title: 'Misi — Money that flows',
      },
    ],
    links: [
      {
        rel: 'preconnect',
        href: 'https://fonts.googleapis.com',
      },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: FONT_CSS_URL,
      },
      {
        rel: 'stylesheet',
        href: appCss,
      },
      {
        rel: 'icon',
        href: '/favicon.svg',
        type: 'image/svg+xml',
      },
      {
        rel: 'icon',
        href: '/favicon.ico',
        sizes: '48x48',
      },
      {
        rel: 'apple-touch-icon',
        href: '/apple-touch-icon.png',
      },
      {
        rel: 'manifest',
        href: '/manifest.webmanifest',
      },
      ...SPLASH_SCREENS.map(({ href, media }) => ({
        rel: 'apple-touch-startup-image',
        href,
        media,
      })),
    ],
  }),
  component: RootComponent,
  shellComponent: RootDocument,
})

function RootComponent() {
  const context = Route.useRouteContext()
  useEffect(syncAppearance, [])

  useEffect(() => {
    syncClientAuth(context.isAuthenticated)
  }, [context.isAuthenticated])

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        invalidateClientAuth()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () =>
      document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js')
    }
  }, [])

  return (
    <ConvexAuthProvider
      client={context.convexQueryClient.convexClient}
      initialToken={context.token}
    >
      <TooltipProvider>
        <RouteProgressBar />
        <Outlet />
        {/* `data-glass-skip`, here and on dialogs and the like: they float above
            the page, so liquid glass must not show them as behind it. */}
        <div data-glass-skip="" className="contents">
          <Toaster />
        </div>
      </TooltipProvider>
    </ConvexAuthProvider>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceScript }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
            TanStackQueryDevtools,
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
