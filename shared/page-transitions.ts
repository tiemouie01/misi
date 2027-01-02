/**
 * Classifies route-to-route navigations into CSS View Transition types so the
 * router can pair each navigation with motion that matches its spatial
 * relationship (sibling tabs, drill-in/out detail views, or full-page shifts).
 */

export const APP_PRIMARY_ROUTES = [
  '/app',
  '/app/budget',
  '/app/debts',
  '/app/categories',
  '/app/settings',
] as const

export type PageTransitionType =
  | 'page-fade'
  | 'app-tab'
  | 'app-tab-forward'
  | 'app-tab-backward'
  | 'app-push'
  | 'app-pop'

export interface RouteTransitionInput {
  fromPathname?: string
  toPathname: string
  pathChanged: boolean
  prefersReducedMotion?: boolean
}

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

export function isAppPathname(pathname: string): boolean {
  const normalized = normalizePathname(pathname)
  return normalized === '/app' || normalized.startsWith('/app/')
}

function appSectionIndex(pathname: string): number {
  const normalized = normalizePathname(pathname)
  return APP_PRIMARY_ROUTES.indexOf(
    normalized as (typeof APP_PRIMARY_ROUTES)[number],
  )
}

/**
 * Depth inside `/app`: primary app sections (`/app`, `/app/budget`,
 * `/app/debts`, `/app/categories`, `/app/settings`) sit at depth 0, while
 * nested detail views like `/app/debts/$debtId` sit at depth 1+.
 */
function appDepth(pathname: string): number {
  const normalized = normalizePathname(pathname)
  if (normalized === '/app') return 0
  const segments = normalized.split('/').filter(Boolean)
  // ['app', '<section>'] -> 0, ['app', 'debts', '<id>'] -> 1
  return Math.max(0, segments.length - 2)
}

/**
 * Returns the CSS View Transition type list for a navigation, or `false` when
 * the navigation should update without a view transition (same-path search or
 * hash updates, initial mount, or reduced motion).
 */
export function resolvePageTransitionTypes({
  fromPathname,
  toPathname,
  pathChanged,
  prefersReducedMotion = false,
}: RouteTransitionInput): Array<PageTransitionType> | false {
  if (prefersReducedMotion || !fromPathname || !pathChanged) {
    return false
  }

  const from = normalizePathname(fromPathname)
  const to = normalizePathname(toPathname)
  if (from === to) {
    return false
  }

  if (isAppPathname(from) && isAppPathname(to)) {
    const fromDepth = appDepth(from)
    const toDepth = appDepth(to)

    if (toDepth > fromDepth) {
      return ['app-push']
    }
    if (toDepth < fromDepth) {
      return ['app-pop']
    }

    const fromIndex = appSectionIndex(from)
    const toIndex = appSectionIndex(to)
    if (fromIndex !== -1 && toIndex !== -1 && fromIndex !== toIndex) {
      return [
        'app-tab',
        toIndex > fromIndex ? 'app-tab-forward' : 'app-tab-backward',
      ]
    }

    return ['app-tab']
  }

  return ['page-fade']
}
