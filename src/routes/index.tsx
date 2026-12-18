import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  Layers,
  PiggyBank,
  Scale,
  Sprout,
  Waves,
  Zap,
} from 'lucide-react'

import { GlassTile } from '#/components/app/home-glass'
import { SourceLink } from '#/components/source-link'
import { AppPreview } from '#/components/marketing/app-preview'
import { GlassBar, PILL_GLASS } from '#/components/marketing/glass-bar'
import { BrandMark, MisiMark } from '#/components/misi-mark'
import { ThemeToggle } from '#/components/theme-toggle'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { GlassButton } from '#/components/ui/glass-button'
import { Card } from '#/components/ui/card'
import { CYCLE, formatK, seedAccounts, seedReconcile } from '#/lib/app-data'
import { WaterWaves } from '#/components/water'

import type { LucideIcon } from 'lucide-react'

export const Route = createFileRoute('/')({ component: Home })

const flowSteps = [
  {
    icon: ArrowDownToLine,
    step: '1',
    title: 'Money comes in',
    body: 'Tell Misi when you get paid. It reminds you if money you expect has not come yet.',
  },
  {
    icon: PiggyBank,
    step: '2',
    title: 'Save a part first',
    body: 'When money comes in, Misi offers to put a part of it in savings. One tap.',
  },
  {
    icon: Sprout,
    step: '3',
    title: 'Grow your savings',
    body: 'When you are ready, move savings into investments or dollars.',
  },
]

const features = [
  {
    icon: Zap,
    title: 'Log spending in seconds',
    body: 'Add spending in under 10 seconds. Type the amount, pick what it was for, done. Things you buy often are one tap away.',
  },
  {
    icon: Scale,
    title: 'Check your balances',
    body: 'Misi works out what each account should hold. You check the real amount. If they are different, Misi helps you fix it.',
  },
  {
    icon: Layers,
    title: 'Separate savings from spending',
    body: 'See how much is in each bank, mobile money and cash. Separately, see how much is for spending and how much is savings.',
  },
]

const reconcileSteps = [
  'See the days you did not add anything',
  'Get reminded of things you often pay for',
  'Add what you forgot, right there',
  'If nothing else works, fix the amount and move on',
]

const reconcileRows = seedReconcile.map((balance) => {
  const account = seedAccounts.find((item) => item.id === balance.accountId)
  const drift = balance.actual - balance.expected
  return {
    account: account?.name ?? balance.accountId,
    expected: formatK(balance.expected),
    actual: formatK(balance.actual),
    drift: drift === 0 ? null : formatK(drift),
  }
})

const gaps = reconcileRows.filter((row) => row.drift).length

function Header() {
  return (
    <GlassBar>
      <a
        href="#top"
        aria-label="Misi"
        className="flex items-center gap-2.5 no-underline"
      >
        <BrandMark />
        <span className="font-display text-2xl font-bold tracking-tight text-sea-ink max-[350px]:sr-only">
          Misi
        </span>
      </a>
      <nav className="hidden items-center gap-7 text-sm font-semibold md:flex">
        <a className="nav-link" href="#flow">
          How it works
        </a>
        <a className="nav-link" href="#features">
          Why Misi
        </a>
        <a className="nav-link" href="#reconcile">
          Check your money
        </a>
      </nav>
      <div className="flex items-center gap-2">
        <ThemeToggle compact />
        <Button asChild className="h-10 px-4 sm:px-5">
          <Link to="/app">Open app</Link>
        </Button>
      </div>
    </GlassBar>
  )
}

/** An icon in a bubble, like the ones in the water. */
function IconBubble({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-13 shrink-0 place-items-center rounded-full border border-(--chip-line) bg-[radial-gradient(circle_at_35%_30%,var(--lit-bubble),transparent_78%)] text-lagoon-deep">
      <Icon className="size-6" strokeWidth={2} />
    </span>
  )
}

function SectionHeading({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mb-6 max-w-2xl sm:mb-8">
      <p className="text-xs font-bold tracking-[0.14em] text-(--water-foam) uppercase">
        {kicker}
      </p>
      <h2 className="font-display mt-3 text-3xl font-bold tracking-tight text-balance text-sea-ink sm:text-4xl">
        {title}
      </h2>
    </div>
  )
}

function Home() {
  return (
    <div id="top" className="app-ground">
      {/* Keep the brightest lines below the copy when the hero stacks. */}
      <WaterWaves crestClassName="min-h-[53rem] sm:min-h-[75rem] lg:min-h-[63rem]" />
      <Header />

      <main className="page-wrap">
        <section className="grid items-center gap-10 pt-12 pb-10 sm:py-16 lg:grid-cols-[1.15fr_1fr] lg:gap-10 lg:py-[clamp(4rem,10vh,7rem)]">
          <div className="mx-auto max-w-xl text-center lg:mx-0 lg:text-left">
            <p className="rise-in flex items-center justify-center gap-2.5 text-xs font-bold tracking-[0.15em] text-(--water-foam) uppercase lg:justify-start">
              <Waves aria-hidden className="size-5 text-(--water-light)" />
              Personal finance for Malawi
            </p>
            <h1
              className="font-display rise-in mt-5 text-[clamp(2.5rem,12vw,4.5rem)] leading-[1.04] font-bold tracking-[-0.045em] text-sea-ink lg:text-[clamp(4rem,6.6vw,4.875rem)]"
              style={{ animationDelay: '80ms' }}
            >
              Money flows.
              <br />
              Misi shows
              <br />
              <em className="text-(--water-light) italic">where it goes.</em>
            </h1>
            <p
              className="rise-in mx-auto mt-6 max-w-md text-[1.0625rem] leading-relaxed text-pretty text-sea-ink-soft sm:text-lg lg:mx-0"
              style={{ animationDelay: '160ms' }}
            >
              See what you can spend until payday. Track your bank accounts,
              mobile money, cash and savings in one place.
            </p>
            {/* Glass stands still: it pictures the page from where it is. */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <Button
                asChild
                size="lg"
                className="group h-12 px-4 text-sm sm:h-14 sm:px-7 sm:text-base"
              >
                <Link to="/app">
                  Start tracking
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Button>
              <GlassButton
                asChild
                tint={0.25}
                optics={PILL_GLASS}
                size="lg"
                className="h-12 border border-(--chip-line) bg-(--chip-bg) px-4 text-sm text-sea-ink! sm:h-14 sm:px-7 sm:text-base"
              >
                <a href="#flow">How it works</a>
              </GlassButton>
            </div>
          </div>
          <AppPreview />
        </section>

        <section id="flow" className="scroll-mt-6 py-12 sm:py-16">
          <SectionHeading
            kicker="How it works"
            title="From payday to savings"
          />
          <div className="grid gap-4 sm:gap-6 md:grid-cols-3">
            {flowSteps.map((s) => (
              <GlassTile key={s.step} className="p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <IconBubble icon={s.icon} />
                  <span className="font-display text-4xl leading-none font-bold text-(--water-light)">
                    0{s.step}
                  </span>
                </div>
                <h3 className="mt-5 text-xl font-bold text-sea-ink">
                  {s.title}
                </h3>
                <p className="mt-1.5 leading-relaxed text-sea-ink-soft">
                  {s.body}
                </p>
              </GlassTile>
            ))}
          </div>
        </section>

        <section id="features" className="scroll-mt-6 py-12 sm:py-16">
          <SectionHeading kicker="Why Misi" title="Your money at a glance" />
          <div className="grid gap-7 border-y border-(--line) py-8 md:grid-cols-3 md:gap-10">
            {features.map((f) => (
              <div key={f.title}>
                <IconBubble icon={f.icon} />
                <h3 className="mt-5 text-xl font-bold text-sea-ink">
                  {f.title}
                </h3>
                <p className="mt-1.5 leading-relaxed text-sea-ink-soft">
                  {f.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="reconcile" className="scroll-mt-6 py-12 sm:py-16">
          <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
            <div>
              <SectionHeading
                kicker="Check your money"
                title="Does Misi match your real money?"
              />
              <p className="-mt-2 max-w-lg text-[1.05rem] leading-relaxed text-sea-ink-soft">
                Every few days, Misi shows what each account{' '}
                <strong className="text-sea-ink">should</strong> hold. You type
                what it <strong className="text-sea-ink">really</strong> holds.
                If they are different, Misi helps you find out why.
              </p>
              <ul className="mt-6 space-y-3.5">
                {reconcileSteps.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 font-medium text-sea-ink-soft"
                  >
                    <span className="mt-0.5 grid size-5.5 shrink-0 place-items-center rounded-full bg-lagoon/22 text-sea-ink dark:bg-lagoon-deep/12">
                      <Check
                        className="size-3 text-(--water-foam)"
                        strokeWidth={3}
                      />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <Card variant="panel" glass className="gap-0 p-4 sm:p-6">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-lg font-bold text-sea-ink">
                  Check your money
                </h3>
                <span className="text-sm text-sea-ink-soft">{CYCLE.label}</span>
              </div>
              <ul className="mt-3 space-y-2.5">
                {reconcileRows.map((r) => (
                  <li
                    key={r.account}
                    className="flex items-center gap-3 rounded-2xl bg-(--well) px-4 py-3"
                  >
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{
                        background: r.drift ? 'var(--coral)' : 'var(--palm)',
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold text-sea-ink">
                      {r.account}
                    </span>
                    <span className="hidden text-sm text-sea-ink-soft tabular-nums sm:inline">
                      {r.expected} →{' '}
                      <span className="text-sea-ink">{r.actual}</span>
                    </span>
                    {r.drift ? (
                      <Badge
                        variant="destructive"
                        className="text-[0.75rem] tracking-normal tabular-nums"
                      >
                        {r.drift}
                      </Badge>
                    ) : (
                      <Badge
                        variant="success"
                        className="text-[0.75rem] tracking-normal"
                      >
                        <Check strokeWidth={3} />
                        Matches
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-coral/10 px-4 py-3">
                <p className="font-semibold text-sea-ink">
                  {gaps === 1
                    ? "One account doesn't match"
                    : `${gaps} accounts don't match`}
                </p>
                <Button asChild className="group">
                  <Link to="/app">
                    Fix it
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </Button>
              </div>
            </Card>
          </div>
        </section>

        <section id="open" className="py-12 sm:py-16">
          <GlassTile className="items-center rounded-[36px] px-6 py-12 text-center sm:py-16">
            <BrandMark className="size-13 rounded-2xl [&_svg]:size-7" />
            <h2 className="font-display mt-5 max-w-xl text-3xl font-bold tracking-tight text-sea-ink sm:text-5xl">
              Ready when the money moves.
            </h2>
            <p className="mt-3 max-w-md text-lg text-sea-ink-soft">
              Put Misi on your phone's home screen and add your first spending
              today.
            </p>
            <Button
              asChild
              size="lg"
              className="group mt-8 h-12 px-5 text-base sm:h-14 sm:px-7"
            >
              <Link to="/app">
                Open Misi
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </Button>
          </GlassTile>
        </section>
      </main>

      <footer className="border-t border-(--line)">
        <div className="page-wrap flex flex-col items-start justify-between gap-3 py-8 text-sm font-medium text-sea-ink-soft sm:flex-row sm:items-center">
          <span className="flex items-center gap-2">
            <MisiMark className="size-4.5" />
            <span className="font-display text-base font-bold text-sea-ink">
              Misi
            </span>
          </span>
          <p>Misi means “water”.</p>
          <SourceLink />
        </div>
      </footer>
    </div>
  )
}
