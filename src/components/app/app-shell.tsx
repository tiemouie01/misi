import { Link } from '@tanstack/react-router'
import {
  ChartNoAxesCombined,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUpDown,
  House,
  LogOut,
  Plus,
  Settings,
  Tags,
  UserRound,
  Users,
} from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import { useOptionalQuickAdd } from '#/components/app/quick-add-provider'
import { GlassLayer } from '#/components/liquid-glass/glass-layer'
import { BrandMark } from '#/components/misi-mark'
import { ThemeToggle } from '#/components/theme-toggle'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { Progress } from '#/components/ui/progress'
import { authClient } from '#/lib/auth-client'
import { errorMessage } from '#/lib/error-message'
import { signOut } from '#/lib/sign-out'
import { cycleDateFormat } from '../../../shared/dashboard-dates'

import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

const DAY_MS = 86_400_000
const SIDEBAR_STORAGE_KEY = 'misi-sidebar'
/** Matches the sidebar's `duration-200` width transition. */
const SIDEBAR_SLIDE_MS = 200

const APP_NAV = [
  { to: '/app', label: 'Home', icon: House, exact: true },
  { to: '/app/budget', label: 'Budget', icon: ChartNoAxesCombined },
  { to: '/app/debts', label: 'Debts', icon: Users },
  { to: '/app/categories', label: 'Categories', icon: Tags },
] as const

const SIDEBAR_NAV = [
  ...APP_NAV,
  { to: '/app/settings', label: 'Settings', icon: Settings },
] as const

type ShellCycle = {
  startsAt: number
  endsAt: number
}

function CycleSummary({
  cycle,
  initialNow,
}: {
  cycle: ShellCycle
  initialNow: number
}) {
  const [now, setNow] = useState(initialNow)
  const totalDays = Math.max(
    1,
    Math.ceil((cycle.endsAt + 1 - cycle.startsAt) / DAY_MS),
  )
  const dayNumber = Math.min(
    totalDays,
    Math.max(1, Math.floor((now - cycle.startsAt) / DAY_MS) + 1),
  )
  useEffect(() => {
    if (dayNumber === totalDays) return
    const nextDay = cycle.startsAt + dayNumber * DAY_MS
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.max(0, nextDay - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [cycle.startsAt, dayNumber, totalDays])
  const range = `${cycleDateFormat.format(cycle.startsAt)} – ${cycleDateFormat.format(cycle.endsAt)}`
  return (
    <div
      data-glass-host=""
      className="rounded-[1.25rem] border border-(--line) bg-(--chip-bg) px-3.5 py-3 text-xs text-sea-ink-soft sidebar-collapsed:hidden"
    >
      <GlassLayer material="tinted" swell={false} optics={CALM} />
      <p className="text-sm font-bold text-sea-ink">This pay month</p>
      <Progress
        className="my-2.5 h-1.5 bg-black/25 [&_[data-slot=progress-indicator]]:from-lagoon [&_[data-slot=progress-indicator]]:to-lagoon-deep"
        value={dayNumber}
        max={totalDays}
        aria-label="Days in this pay month"
      />
      <div className="flex justify-between gap-1 tabular-nums">
        <span>{range}</span>
        <span>
          Day {dayNumber} of {totalDays}
        </span>
      </div>
    </div>
  )
}

// The root document script applies the saved state to <html> before first
// paint; the sidebar reads it from there so the two never disagree.
function subscribeToSidebarState(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-sidebar'],
  })
  return () => observer.disconnect()
}

function sidebarCollapsed() {
  return document.documentElement.dataset.sidebar === 'collapsed'
}

/** Opens quick add. Renders nothing until quick add is available (it needs
 * onboarding data), so the shell can render on every /app page. */
function AddButton({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  const quickAdd = useOptionalQuickAdd()
  if (!quickAdd) return null
  return (
    <Button
      type="button"
      aria-label="Add transaction"
      aria-keyshortcuts="N"
      title="Add transaction (N)"
      className={className}
      onClick={() => quickAdd.openSheet({ mode: 'expense' })}
    >
      {children}
    </Button>
  )
}

/** Calm tinted glass, lit a little at the rim. */
const CALM: GlassOptics = { inner: 0.1, fresnel: 0.35, shadow: 0.5 }

/** A pill of glass under the current page's link. */
function NavLink({
  item,
  className,
  children,
}: {
  item: (typeof SIDEBAR_NAV)[number]
  className: string
  children: React.ReactNode
}) {
  return (
    <Link
      to={item.to}
      activeOptions={'exact' in item ? { exact: true } : undefined}
      activeProps={{ 'aria-current': 'page' }}
      data-glass-host=""
      className={className}
    >
      {({ isActive }) => (
        <>
          {/* The glass must be the link's first child. */}
          {isActive && <GlassLayer material="tinted" optics={CALM} />}
          {children}
        </>
      )}
    </Link>
  )
}

const sidebarLinkClassName =
  'flex h-11 items-center gap-3 rounded-full px-4 text-[0.95rem] font-semibold whitespace-nowrap text-sea-ink-soft no-underline outline-none transition-colors hover:bg-(--chip-bg) hover:text-sea-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lagoon focus-visible:outline-solid data-[status=active]:bg-(--water-foam) data-[status=active]:font-bold data-[status=active]:text-(--water-deep)! [&_svg]:size-5 [&_svg]:shrink-0 sidebar-collapsed:h-14 sidebar-collapsed:flex-col sidebar-collapsed:justify-center sidebar-collapsed:gap-1 sidebar-collapsed:rounded-[1.25rem] sidebar-collapsed:px-0 sidebar-collapsed:text-[0.6875rem]'

function saveSidebarState(collapsed: boolean) {
  try {
    if (collapsed) localStorage.setItem(SIDEBAR_STORAGE_KEY, 'collapsed')
    else localStorage.removeItem(SIDEBAR_STORAGE_KEY)
  } catch {
    // Storage can be unavailable (private mode); the toggle still works.
  }
}

/** The signed-in user, opening a menu with account settings and sign out. */
function SidebarUserMenu() {
  const { data: session } = authClient.useSession()
  const [signingOut, setSigningOut] = useState(false)
  const user = session?.user
  const name = user?.name || 'Your account'

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await signOut()
    } catch (caught) {
      setSigningOut(false)
      toast.error(errorMessage(caught, 'Unable to sign out'))
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          aria-label={`Account: ${name}`}
          className="h-auto w-full justify-start gap-3 rounded-[1.25rem] py-2 pr-3 pl-2 text-left font-normal sidebar-collapsed:justify-center sidebar-collapsed:px-0"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/14 text-sea-ink dark:bg-lagoon-deep/12">
            <UserRound className="size-5" />
          </span>
          <span className="min-w-0 flex-1 sidebar-collapsed:hidden">
            <span className="block truncate text-sm font-bold text-sea-ink">
              {name}
            </span>
            {user?.email && (
              <span className="block truncate text-xs text-sea-ink-soft">
                {user.email}
              </span>
            )}
          </span>
          <ChevronsUpDown className="size-4 text-sea-ink-soft sidebar-collapsed:hidden" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-64 p-1.5">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-bold">{name}</p>
          {user?.email && (
            <p className="truncate text-xs text-sea-ink-soft">{user.email}</p>
          )}
        </div>
        <div className="my-1 h-px bg-(--line)" />
        <Button
          asChild
          variant="ghost"
          className="w-full justify-start gap-2.5 px-2.5 font-semibold text-sea-ink!"
        >
          <Link to="/app/settings">
            <Settings className="text-sea-ink-soft" />
            Account settings
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={signingOut}
          className="w-full justify-start gap-2.5 px-2.5 font-semibold text-sea-ink"
          onClick={() => void handleSignOut()}
        >
          <LogOut className="text-sea-ink-soft" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
      </PopoverContent>
    </Popover>
  )
}

/** Desktop and tablet navigation, on clear glass over the water.
 * Collapses to a labelled rail; Add stays its
 * first, largest item either way. The width slides: collapsing clips the
 * expanded content until the rail fades in, expanding reveals it. */
export function AppSidebar({
  cycle,
  initialNow,
}: {
  cycle?: ShellCycle | null
  initialNow: number
}) {
  const collapsed = useSyncExternalStore(
    subscribeToSidebarState,
    sidebarCollapsed,
    () => false,
  )

  function toggle() {
    const root = document.documentElement
    if (collapsed) {
      delete root.dataset.sidebar
      saveSidebarState(false)
      return
    }
    if (root.dataset.sidebarMotion) return
    saveSidebarState(true)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.dataset.sidebar = 'collapsed'
      return
    }
    root.dataset.sidebarMotion = 'collapsing'
    window.setTimeout(() => {
      root.dataset.sidebar = 'collapsed'
      delete root.dataset.sidebarMotion
    }, SIDEBAR_SLIDE_MS)
  }

  return (
    <aside
      aria-label="Menu"
      data-vt="app-sidebar"
      className="fixed top-0 left-0 z-20 hidden h-dvh w-(--sidebar-width) p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pr-0 transition-[width] duration-200 ease-out motion-reduce:transition-none md:flex"
    >
      <div
        data-glass-host=""
        className="flex min-w-0 flex-1 flex-col [--glass-tint:var(--ground-b)] rounded-[28px] border border-white/20 bg-(--ground-b)/30 backdrop-blur-sm backdrop-saturate-150 [--chip-bg:color-mix(in_oklab,var(--ground-a),var(--lagoon)_8%)] [--link-bg-hover:color-mix(in_oklab,var(--ground-a),var(--lagoon)_16%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_12px_32px_rgba(6,30,28,0.18)] dark:border-(--line)"
      >
        <NavigationGlass />
        <div className="flex flex-1 flex-col overflow-x-hidden overflow-y-auto rounded-[inherit] px-3 pt-4 pb-3 sidebar-collapsed:px-1.5">
          {/* Fixed width while expanded so the slide clips content instead of
          reflowing it; the rail layout fades in once the slide ends. */}
          <div className="flex w-56.5 flex-1 flex-col gap-6 sidebar-collapsed:w-full sidebar-collapsed:animate-in sidebar-collapsed:items-center sidebar-collapsed:duration-200 sidebar-collapsed:fade-in-0">
            <div className="flex items-center justify-between sidebar-collapsed:flex-col sidebar-collapsed:gap-3">
              <Link
                to="/app"
                aria-label="Misi home"
                className="flex items-center gap-2.5 px-1 no-underline"
              >
                <BrandMark />
                <span className="font-display text-2xl font-bold tracking-tight text-sea-ink sidebar-collapsed:hidden">
                  Misi
                </span>
              </Link>
              <ThemeToggle compact />
            </div>

            {/* Recreate the glass when the square rail button becomes a pill. */}
            <AddButton
              key={collapsed ? 'rail' : 'expanded'}
              className="h-12 w-full justify-start gap-2 pr-3 pl-4 text-sm sidebar-collapsed:size-16 sidebar-collapsed:flex-col sidebar-collapsed:justify-center sidebar-collapsed:gap-0.5 sidebar-collapsed:rounded-[1.25rem] sidebar-collapsed:p-0 sidebar-collapsed:text-xs"
            >
              <Plus
                className="size-5 sidebar-collapsed:size-6"
                strokeWidth={2.6}
              />
              <span className="sidebar-collapsed:hidden">Add transaction</span>
              <span className="hidden sidebar-collapsed:inline">Add</span>
              <kbd
                aria-hidden
                className="ml-auto grid size-6 place-items-center rounded-full bg-(--btn-text)/15 font-sans text-xs font-bold sidebar-collapsed:hidden"
              >
                N
              </kbd>
            </AddButton>

            <nav
              aria-label="App"
              className="flex w-full flex-col gap-1.5 border-t border-(--line) pt-4"
            >
              {SIDEBAR_NAV.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    item={item}
                    className={sidebarLinkClassName}
                  >
                    <Icon />
                    {item.label}
                  </NavLink>
                )
              })}
            </nav>

            <div className="mt-auto flex w-full flex-col gap-2">
              {cycle && (
                <CycleSummary
                  key={cycle.startsAt}
                  cycle={cycle}
                  initialNow={initialNow}
                />
              )}
              <SidebarUserMenu />
              <Button
                type="button"
                variant="ghost"
                aria-expanded={!collapsed}
                aria-label={collapsed ? 'Open menu' : 'Collapse menu'}
                className="h-11 justify-start px-4 font-semibold sidebar-collapsed:justify-center sidebar-collapsed:px-0"
                onClick={toggle}
              >
                {collapsed ? (
                  <ChevronsRight className="size-5" />
                ) : (
                  <ChevronsLeft className="size-5" />
                )}
                <span className="sidebar-collapsed:hidden">Collapse menu</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}

const NAV_GLASS: GlassOptics = {
  borderColor: '#fff',
  borderAlpha: 0.26,
  light: 0.45,
  rimWidth: 0.5,
  mirror: 0.25,
  saturation: 1.35,
  refraction: 0.65,
  fresnel: 0.6,
  rim: 1.2,
  inner: 0.1,
  shadow: 0.4,
  dark: { tint: 0.2 },
}

function NavigationGlass() {
  return (
    <GlassLayer
      material="clear"
      swell={false}
      tint={0.48}
      blur={5}
      slack={{ y: 256, fixedWidth: true }}
      optics={NAV_GLASS}
    />
  )
}

/** Phone-only top bar; navigation lives in the bottom tab bar. */
export function AppMobileHeader() {
  return (
    <header
      data-glass-skip=""
      data-vt="app-mobile-header"
      className="fixed inset-x-0 top-0 z-20 flex h-(--header-height) flex-col justify-end px-3 md:hidden"
    >
      <div
        data-glass-host=""
        className="relative [--glass-tint:white] dark:[--glass-tint:var(--water-deep)] flex h-14 items-center justify-between gap-3 rounded-full border border-(--chip-line) bg-white/42 dark:bg-(--ground-b)/45 pr-1.5 pl-2.5 shadow-[inset_0_1px_0_var(--inset-glint),0_8px_24px_rgba(6,30,28,0.22)] backdrop-blur-[6px] backdrop-contrast-70 dark:backdrop-contrast-100 dark:backdrop-brightness-80 backdrop-saturate-150 [--sea-ink:var(--water-deep)] dark:[--sea-ink:white]"
      >
        <NavigationGlass />
        <Link
          to="/app"
          className="flex items-center gap-2.5 rounded-full pr-3 no-underline focus-visible:outline-2 focus-visible:outline-lagoon"
        >
          <BrandMark className="rounded-full text-(--water-deep) dark:text-(--water-light)" />
          <span className="font-display text-xl font-bold tracking-tight text-sea-ink">
            Misi
          </span>
        </Link>
        <ThemeToggle
          compact
          className="ml-auto text-(--water-deep) dark:text-(--water-foam)"
        />
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-11 text-sea-ink data-[status=active]:bg-white/16"
        >
          <Link
            to="/app/settings"
            aria-label="Settings"
            activeProps={{ 'aria-current': 'page' }}
          >
            <Settings className="size-5" />
          </Link>
        </Button>
      </div>
    </header>
  )
}

const bottomNavLinkClassName =
  'flex h-13 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-semibold text-(--water-deep)! dark:text-white! no-underline outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lagoon focus-visible:outline-solid data-[status=active]:bg-(--water-deep) dark:data-[status=active]:bg-(--water-foam) data-[status=active]:font-extrabold data-[status=active]:text-white! dark:data-[status=active]:text-(--water-deep)! [&_svg]:size-5.5 [&_svg]:shrink-0'

function BottomNavLink({ item }: { item: (typeof APP_NAV)[number] }) {
  const Icon = item.icon
  return (
    <NavLink item={item} className={bottomNavLinkClassName}>
      <Icon />
      <span className="max-w-full truncate">{item.label}</span>
    </NavLink>
  )
}

/** Phone tab bar floating over the page, with Add raised in the middle,
 * reachable from every page. Equal outer columns leave room for Categories
 * on narrow phones while keeping Add centred. */
export function AppBottomNav() {
  const [home, budget, debts, categories] = APP_NAV
  return (
    <nav
      aria-label="App"
      data-glass-skip=""
      data-glass-host=""
      data-vt="app-bottom-nav"
      className="[--glass-tint:white] dark:[--glass-tint:var(--water-deep)] fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-30 grid h-16 grid-cols-[minmax(4.125rem,1fr)_1fr_minmax(3.75rem,1fr)_1fr_minmax(4.125rem,1fr)] items-center rounded-full border border-white/20 bg-white/42 dark:bg-(--ground-b)/50 px-1.5 shadow-[inset_0_1px_0_var(--inset-glint),0_10px_30px_rgba(3,29,34,0.32)] backdrop-blur-sm backdrop-contrast-70 dark:backdrop-contrast-100 dark:backdrop-brightness-85 backdrop-saturate-150 md:hidden"
    >
      <NavigationGlass />
      <BottomNavLink item={home} />
      <BottomNavLink item={budget} />
      <div className="flex flex-col items-center self-end pb-2">
        <AddButton className="-mt-8 size-15 p-0 [--btn-a:var(--water-light)] [--btn-text:var(--water-deep)]">
          <Plus className="size-6.5" strokeWidth={2.6} />
        </AddButton>
        <span
          aria-hidden
          className="mt-0.5 text-[0.6875rem] font-extrabold text-(--water-deep) dark:text-white"
        >
          Add
        </span>
      </div>
      <BottomNavLink item={debts} />
      <BottomNavLink item={categories} />
    </nav>
  )
}
