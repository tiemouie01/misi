import { convexQuery } from '@convex-dev/react-query'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import {
  createFileRoute,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import { useConvexAuth, useMutation } from 'convex/react'
import { Suspense, useEffect, useRef, useState } from 'react'

import { api } from '../../convex/_generated/api'
import {
  APP_PRIMARY_ROUTES,
  normalizePathname,
} from '../../shared/page-transitions'
import {
  AppBottomNav,
  AppMobileHeader,
  AppSidebar,
} from '#/components/app/app-shell'
import { IncomeSourcesTask } from '#/components/app/income-sources-task'
import { QuickAddProvider } from '#/components/app/quick-add-provider'
import { ReconcileTask } from '#/components/app/reconcile-task'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { errorMessage } from '#/lib/error-message'
import { WaterWaves } from '#/components/water'

const bootstrapQuery = convexQuery(api.misi.bootstrap, {})

const APP_TASKS = ['reconcile', 'income-sources'] as const

export type AppTask = (typeof APP_TASKS)[number]

export const Route = createFileRoute('/app')({
  validateSearch: (search): { task?: AppTask } => ({
    task: APP_TASKS.includes(search.task as AppTask)
      ? (search.task as AppTask)
      : undefined,
  }),
  beforeLoad: ({ context }) => {
    if (!context.isAuthenticated) throw redirect({ to: '/login' })
  },
  loader: () => ({ now: Date.now() }),
  component: AppLayout,
})

function closeAppTask(navigate: ReturnType<typeof useNavigate>) {
  return navigate({
    to: '.',
    search: (prev) => ({ ...prev, task: undefined }),
    replace: true,
  })
}

function TaskOverlayFallback() {
  return (
    <div className="flex min-h-48 items-center justify-center text-sm text-sea-ink-soft">
      Loading…
    </div>
  )
}

function AppTaskOverlays({
  task,
  onClose,
}: {
  task?: AppTask
  onClose: () => void
}) {
  return (
    <>
      <Dialog
        open={task === 'reconcile'}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
      >
        <DialogContent sheet className="max-h-[min(90vh,760px)]">
          <DialogHeader className="sr-only">
            <DialogTitle>Reconcile</DialogTitle>
            <DialogDescription>
              Compare Misi balances with your real accounts.
            </DialogDescription>
          </DialogHeader>
          <Suspense fallback={<TaskOverlayFallback />}>
            <ReconcileTask />
          </Suspense>
        </DialogContent>
      </Dialog>
      <Dialog
        open={task === 'income-sources'}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
      >
        <DialogContent sheet className="max-h-[min(90vh,760px)]">
          <DialogHeader>
            <DialogTitle>Income sources</DialogTitle>
            <DialogDescription>
              Update the income you expect each cycle and its savings split.
            </DialogDescription>
          </DialogHeader>
          <Suspense fallback={<TaskOverlayFallback />}>
            <IncomeSourcesTask onClose={onClose} />
          </Suspense>
        </DialogContent>
      </Dialog>
    </>
  )
}

function AppLayout() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const router = useRouter()
  const pathname = useLocation({ select: (location) => location.pathname })
  const convexAuth = useConvexAuth()
  const { task } = Route.useSearch()
  const { now } = Route.useLoaderData()
  const { data } = useSuspenseQuery(bootstrapQuery)
  const ensureDefaultCategories = useMutation(api.misi.ensureDefaultCategories)
  const requestedCategorySeed = useRef(false)
  const preloadedPrimaryTabs = useRef(false)
  const lastPathnameRef = useRef(pathname)
  const [setupError, setSetupError] = useState<string | null>(null)
  const categoryCount = data?.categories.length ?? 0

  // Warm the sibling primary /app routes during idle time so first-tap
  // mobile and quick desktop tab switches transition immediately without
  // waiting on code chunks or Convex round-trips.
  useEffect(() => {
    if (preloadedPrimaryTabs.current || !data?.settings?.onboardedAt) return
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection
    if (connection?.saveData) return
    preloadedPrimaryTabs.current = true
    const current = normalizePathname(pathname)
    const warm = () => {
      for (const to of APP_PRIMARY_ROUTES) {
        if (to === current) continue
        void router.preloadRoute({ to }).catch(() => {
          // Best-effort prefetch; navigation still loads normally on demand.
        })
      }
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 1500 })
      return () => window.cancelIdleCallback(id)
    }
    const timer = globalThis.setTimeout(warm, 600)
    return () => globalThis.clearTimeout(timer)
  }, [data?.settings?.onboardedAt, pathname, router])

  // Refresh the floating shell glass once a route transition settles so its
  // refraction reflects the newly mounted page underneath.
  useEffect(() => {
    if (lastPathnameRef.current === pathname) return
    lastPathnameRef.current = pathname
    const timer = window.setTimeout(() => {
      const hosts = document.querySelectorAll(
        '[data-vt="app-mobile-header"] [data-glass-host], [data-vt="app-bottom-nav"][data-glass-host], [data-vt="app-sidebar"] [data-glass-host]',
      )
      for (const host of hosts) {
        host.dispatchEvent(new Event('glass-measure'))
      }
    }, 280)
    return () => window.clearTimeout(timer)
  }, [pathname])

  // Convex only reports signed out once the auth server has said so, e.g.
  // the session expired while the tab was suspended. Every call would fail
  // from here, so send the user to sign in again.
  useEffect(() => {
    if (!convexAuth.isLoading && !convexAuth.isAuthenticated) {
      void navigate({ to: '/login', replace: true })
    }
  }, [convexAuth.isLoading, convexAuth.isAuthenticated, navigate])

  useEffect(() => {
    if (
      requestedCategorySeed.current ||
      !data?.settings?.onboardedAt ||
      categoryCount > 0
    ) {
      return
    }
    requestedCategorySeed.current = true
    void ensureDefaultCategories({})
      .then(() => {
        setSetupError(null)
        return queryClient.invalidateQueries({
          queryKey: bootstrapQuery.queryKey,
        })
      })
      .catch((error) => {
        requestedCategorySeed.current = false
        setSetupError(errorMessage(error, 'Unable to set up your categories'))
        console.error('Unable to set up categories', error)
      })
  }, [categoryCount, data, ensureDefaultCategories, queryClient])

  return (
    <QuickAddProvider>
      {/* Reserve space for viewport-fixed navigation so Safari never has to
          reposition sticky glass while scrolling. */}
      <div className="app-ground [--header-height:calc(env(safe-area-inset-top)+4rem)] [--sidebar-width:16.5rem] sidebar-narrow:[--sidebar-width:6rem]">
        <WaterWaves />
        <AppSidebar cycle={data?.currentCycle} initialNow={now} />
        <div className="pt-(--header-height) transition-[padding-left] duration-200 ease-out motion-reduce:transition-none md:pt-0 md:pl-(--sidebar-width)">
          <AppMobileHeader />
          {setupError && categoryCount === 0 && (
            <p
              role="alert"
              className="page-wrap py-4 text-sm font-semibold text-coral-deep"
            >
              <span className="app-surface block rounded-xl bg-(--card-solid) px-4 py-3">
                {setupError}
              </span>
            </p>
          )}
          <Outlet />
          {/* Together with <main>'s own bottom padding, keeps the end of the
              page clear of the phone tab bar and its raised Add button. */}
          <div
            aria-hidden
            className="h-[calc(var(--app-bottom-nav-h)+1.5rem)] md:h-8"
          />
        </div>
      </div>
      <AppBottomNav />
      <AppTaskOverlays
        task={task}
        onClose={() => void closeAppTask(navigate)}
      />
    </QuickAddProvider>
  )
}
