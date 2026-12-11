import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  Layers,
  PiggyBank,
  Scale,
  Sprout,
  Zap,
} from 'lucide-react'

import { GlassTile } from '#/components/app/home-glass'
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
    title: 'Quick to add',
    body: 'Add spending in under 10 seconds. Type the amount, pick what it was for, done. Things you buy often are one tap away.',
  },
  {
    icon: Scale,
    title: 'Matches your real money',
    body: 'Misi works out what each account should hold. You check the real amount. If they are different, Misi helps you fix it.',
  },
  {
    icon: Layers,
    title: 'Where it is, and what it is for',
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
      <a href="#top" className="flex items-center gap-2.5 no-underline">
        <BrandMark />
        <span className="font-display text-2xl font-bold tracking-tight text-sea-ink">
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
        {/* The smallest phones only have room for the button. */}
        <div className="max-[359px]:hidden">
          <ThemeToggle compact />
        </div>
        <Button asChild className="h-10 px-5">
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
      <p className="text-sm font-semibold text-sea-ink-soft">{kicker}</p>
      <h2 className="font-display mt-1 text-3xl font-bold tracking-tight text-sea-ink sm:text-4xl">
        {title}
      </h2>
    </div>
  )
}

function Home() {
  return (
    <div id="top" className="app-ground">
      <WaterWaves />
      <Header />

      <main className="page-wrap">
        <section className="pt-10 pb-12 sm:pt-16 sm:pb-16">
          <div className="mx-auto max-w-4xl text-center">
            <p className="rise-in text-sm font-semibold text-sea-ink-soft">
              Money app for Malawi
            </p>
            <h1
              className="font-display rise-in mt-3 text-[2.75rem] leading-[1.04] font-bold tracking-tight text-sea-ink sm:text-6xl lg:text-7xl"
              style={{ animationDelay: '80ms' }}
            >
              Money flows.
              <br />
              Misi shows{' '}
              <em className="text-lagoon-deep italic">where it goes.</em>
            </h1>
            <p
              className="rise-in mx-auto mt-5 max-w-xl text-lg leading-relaxed text-sea-ink-soft"
              style={{ animationDelay: '160ms' }}
            >
              Banks, mobile money, cash and savings in one place. See how much
              you can spend until payday.
            </p>
            {/* Glass stands still: it pictures the page from where it is. */}
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Button
                asChild
                size="lg"
                className="group h-14 px-8 text-[1.05rem]"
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
                className="h-14 border border-(--chip-line) bg-(--chip-bg) px-8 text-[1.05rem] text-sea-ink!"
              >
                <a href="#flow">See how it works</a>
              </GlassButton>
            </div>
            <div
              className="rise-in mt-7 flex flex-wrap justify-center gap-x-8 gap-y-3 text-sm font-semibold text-sea-ink-soft"
              style={{ animationDelay: '320ms' }}
            >
              <span className="flex items-center gap-2">
                <Zap className="size-4 text-lagoon" /> Add spending in seconds
              </span>
              <span className="flex items-center gap-2">
                <Scale className="size-4 text-lagoon" /> Matches your real money
              </span>
            </div>
          </div>

          <div className="mt-12 sm:mt-16">
            <AppPreview />
          </div>
        </section>

        <section id="flow" className="scroll-mt-6 py-12 sm:py-16">
          <SectionHeading
            kicker="How it works"
            title="From payday to savings, step by step."
          />
          <div className="grid gap-4 sm:gap-6 md:grid-cols-3">
            {flowSteps.map((s) => (
              <GlassTile key={s.step} className="p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <IconBubble icon={s.icon} />
                  <span className="font-display text-4xl leading-none font-bold text-lagoon-deep/70">
                    {s.step}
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
          <SectionHeading kicker="Why Misi" title="Simple, and honest." />
          <div className="grid gap-4 sm:gap-6 md:grid-cols-3">
            {features.map((f) => (
              <GlassTile key={f.title} className="p-6 sm:p-7">
                <IconBubble icon={f.icon} />
                <h3 className="mt-5 text-xl font-bold text-sea-ink">
                  {f.title}
                </h3>
                <p className="mt-1.5 leading-relaxed text-sea-ink-soft">
                  {f.body}
                </p>
              </GlassTile>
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
                      <Check className="size-3 text-lagoon" strokeWidth={3} />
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
              className="group mt-8 h-14 px-8 text-[1.05rem]"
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
          <p>Misi means “water”. Money flows; Misi shows where it goes.</p>
        </div>
      </footer>
    </div>
  )
}
