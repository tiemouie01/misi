import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { RotateCcw, Waves } from 'lucide-react'
import { MisiWaveLive } from '#/components/mascot/misi-wave-live'
import { MISI_ON_CARD, MisiWave } from '#/components/mascot/misi-wave'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Card } from '#/components/ui/card'
import { Switch } from '#/components/ui/switch'
import './preview.css'
import type { MisiMood } from '#/components/mascot/misi-wave'

const moods = [
  ['idle', 'On track', 0.75, 0],
  ['dip', 'Spend saved', 0.58, 0.24],
  ['swell', 'Income added', 0.92, 0.68],
  ['low', 'A little left', 0.12, 0],
  ['choppy', 'Over plan', 0, 0],
  ['proud', 'Day complete', 0.8, 1],
  ['boing', 'Tap to play', 0.75, 0.07],
] as const
const themes = ['lagoon', 'jade', 'sapphire', 'amethyst', 'rose', 'amber']

function Studio() {
  const stage = useRef<HTMLDivElement>(null)
  const [mood, setMood] = useState<MisiMood>('idle')
  const [level, setLevel] = useState(0.75)
  const [key, replay] = useState(0)
  const [theme, setTheme] = useState('lagoon')
  const [light, setLight] = useState(false)
  const [still, setStill] = useState(false)
  const [short, setShort] = useState(false)
  return (
    <main
      data-theme={theme}
      className="mx-auto max-w-6xl px-5 py-8 text-sea-ink sm:px-10"
    >
      <header className="mb-6 flex items-center gap-3">
        <Waves className="size-8 text-(--water-ink)" />
        <h1 className="font-serif text-3xl font-bold tracking-tight">
          Misi Wave
        </h1>
        <span className="ml-auto text-xs font-bold tracking-widest uppercase">
          Motion studio
        </span>
      </header>
      <div className="grid gap-5 md:grid-cols-[1fr_340px]">
        <Card
          ref={stage}
          className={
            'relative min-h-88 items-center justify-center overflow-hidden rounded-3xl ' +
            (light ? 'bg-white' : 'palette-swatch text-white')
          }
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 640 400"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full opacity-20"
            fill="none"
            stroke="currentColor"
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <path
                key={i}
                transform={`translate(0 ${i * 13})`}
                d="M-20 282 Q85 222 207 295 T460 295 T700 271"
              />
            ))}
            {[
              [88, 113, 9],
              [110, 90, 4],
              [533, 202, 13],
              [561, 167, 6],
              [514, 148, 3],
            ].map(([x, y, r]) => (
              <circle key={x} cx={x} cy={y} r={r} />
            ))}
          </svg>
          <div className="absolute top-5 left-6 text-sm font-semibold capitalize">
            {theme} · {light ? 'Card' : 'Water'}
          </div>
          <MisiWaveLive
            className="relative cursor-pointer"
            size={214}
            mood={mood}
            level={level}
            moodKey={key}
            palette={light ? MISI_ON_CARD : undefined}
            reducedMotion={still}
            restAfter={short ? 0 : 5}
          />
          <div className="absolute inset-x-6 bottom-5 flex items-center justify-between">
            <span className="font-serif text-3xl capitalize">{mood}</span>
            <Button
              variant="outline"
              disabled={still}
              className="bg-white"
              onClick={() => replay(key + 1)}
            >
              <RotateCcw />
              Replay
            </Button>
          </div>
        </Card>
        <Card className="gap-5 rounded-3xl bg-white p-6 text-sm font-semibold">
          <label>
            Plan remaining{' '}
            <span className="float-right tabular-nums">
              {Math.round(level * 100)}%
            </span>
            <Input
              className="mt-2 h-6 border-0 bg-none px-0 py-0 accent-(--water-ink) shadow-none"
              type="range"
              min={0}
              max={100}
              value={Math.round(level * 100)}
              onChange={(e) => setLevel(e.target.valueAsNumber / 100)}
            />
          </label>
          <div>
            Palette <span className="float-right capitalize">{theme}</span>
            <div className="mt-3 flex justify-between">
              {themes.map((name) => (
                <Button
                  key={name}
                  data-theme={name}
                  aria-label={name}
                  title={name}
                  aria-pressed={theme === name}
                  size="icon-sm"
                  variant="ghost"
                  className="palette-swatch aria-pressed:outline-2 aria-pressed:outline-sea-ink aria-pressed:outline-offset-2"
                  onClick={() => setTheme(name)}
                />
              ))}
            </div>
          </div>
          <hr />
          {(
            [
              ['Light card', light, setLight],
              ['Reduced motion', still, setStill],
              ['Rest immediately', short, setShort],
            ] as const
          ).map(([label, value, change]) => (
            <label key={label} className="flex items-center justify-between">
              {label}
              <Switch checked={value} onCheckedChange={change} />
            </label>
          ))}
        </Card>
      </div>
      <h2 className="mt-7 mb-4 font-serif text-2xl font-bold">Choose a mood</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {moods.map(([name, caption, amount, time]) => (
          <Button
            key={name}
            variant="outline"
            aria-pressed={mood === name}
            className="h-auto flex-col gap-1 rounded-2xl bg-white px-1 pt-2 pb-4 aria-pressed:border-(--water-ink) aria-pressed:ring-1 aria-pressed:ring-(--water-ink)"
            onClick={() => {
              stage.current?.scrollIntoView({
                block: 'nearest',
                behavior: 'instant',
              })
              setMood(name)
              setLevel(amount)
              replay(key + 1)
            }}
          >
            <MisiWave
              className="size-19"
              mood={name}
              t={time}
              level={amount}
              energy={0}
              palette={MISI_ON_CARD}
            />
            <span className="capitalize">{name}</span>
            <span className="text-xs font-normal">{caption}</span>
          </Button>
        ))}
      </div>
      <p className="mt-4 text-sm text-sea-ink-soft">
        Each mood loads a sample balance. Adjust the slider to try another
        amount. System motion preferences always apply.
      </p>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Studio />)
