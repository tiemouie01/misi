/**
 * The Misi wave: the logo's wave with a face, and its coin floating above.
 *
 * A pure function of time: no hooks, timers or CSS animation, so any moment
 * can be drawn exactly. `level` is the share of the plan still unspent, and
 * the body rises and falls with it. `energy` scales the idle motion, so the
 * live wrapper (misi-wave-live.tsx) can let it settle and stop drawing.
 */

export type MisiMood =
  | 'idle' // rolls gently, the coin bobbing above
  | 'dip' // a spend saved: ducks, splashes, the coin drops and bounces
  | 'swell' // money in: rises up and tosses the coin
  | 'boing' // a tap: a wobble
  | 'low' // nearly spent: a low ripple, tired and a little concerned
  | 'choppy' // over the plan: short uneasy chop, a worried face
  | 'proud' // a day closed or a streak kept: curls right over, eyes smiling

export type MisiPalette = {
  body: string
  depth: string // the darker water low in the body
  foam: string // the crest
  line: string // the outline
  face: string
  cheek: string
  coin: string
  coinEdge: string
}

// Both read the app's theme variables, so every palette works. Use
// MISI_ON_WATER on the water, on glass and in dark mode (a foam outline), and
// MISI_ON_CARD on light cards (a deep outline).
export const MISI_ON_WATER: MisiPalette = {
  body: 'var(--water-current)',
  depth: 'var(--water-ink)',
  foam: 'var(--water-foam)',
  line: 'var(--water-foam)',
  face: 'var(--water-deep)',
  cheek: '#ffa08c',
  coin: '#ffd15c',
  coinEdge: '#b9781a',
}
export const MISI_ON_CARD: MisiPalette = {
  ...MISI_ON_WATER,
  line: 'var(--water-deep)',
}

// How long each one-shot mood plays before the wave settles (seconds). 0 means it holds.
export const MISI_DURATION: Record<MisiMood, number> = {
  idle: 0,
  dip: 1.4,
  swell: 1.9,
  boing: 0.9,
  low: 0,
  choppy: 0,
  proud: 0,
}

export type MisiWaveProps = {
  t: number
  mood?: MisiMood
  moodStart?: number
  level?: number // 0 to 1
  energy?: number // 0 holds a calm pose, 1 moves fully
  size?: number // rendered width in px
  palette?: MisiPalette
  id?: string // unique per figure on a page, for the clip path
  className?: string
}

const TAU = Math.PI * 2
const BASE = 93
const r2 = (v: number) => Math.round(v * 100) / 100
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const between = (u: number, a: number, b: number) => clamp((u - a) / (b - a))
const smooth = (v: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(v))
const bump = (u: number, a: number, b: number) =>
  u > a && u < b ? Math.sin(Math.PI * between(u, a, b)) : 0
const settle = (u: number, k = 3.6, w = 14) =>
  u < 0 ? 0 : Math.exp(-k * u) * Math.cos(w * u)

// Three outlines with the same six curves, so any pose is a blend of them: start, then (c1, c2, end) each.
// Left foot, up the back, over the crest to the curl's tip, back under the curl, down the front.
const RIPPLE = [
  4, 92, 16, 92, 24, 86, 32, 78, 42, 68, 56, 61, 70, 62, 82, 62, 91, 68, 91, 76,
  88, 72, 84, 71, 81, 73, 79, 75, 81, 78, 85, 81, 93, 88, 106, 91, 116, 92,
]
const FULL = [
  6, 92, 20, 92, 25, 76, 31, 58, 38, 36, 54, 18, 74, 17, 92, 16, 104, 28, 102,
  44, 97, 35, 88, 33, 82, 39, 76, 46, 78, 57, 84, 66, 91, 78, 102, 90, 114, 92,
]
const CURL = [
  8, 92, 20, 92, 24, 74, 29, 56, 35, 32, 52, 12, 74, 11, 97, 10, 114, 40, 98,
  56, 102, 44, 92, 32, 82, 38, 75, 45, 77, 57, 83, 66, 91, 78, 100, 90, 112, 92,
]

function outline(level: number, curl: number, roll: number) {
  const k = clamp(level) ** 0.85
  return RIPPLE.map((v, i) => {
    const p = mix(mix(v, FULL[i], k), CURL[i], curl)
    if (i % 2) return p
    // The roll leans the crest, not the feet: the higher the point, the further it moves.
    const y = mix(mix(RIPPLE[i + 1], FULL[i + 1], k), CURL[i + 1], curl)
    return p + roll * ((92 - y) / 75)
  })
}

const n = (p: number[], i: number) => `${r2(p[i])} ${r2(p[i + 1])}`
const curve = (p: number[], i: number) =>
  `C${n(p, i)} ${n(p, i + 2)} ${n(p, i + 4)}`
const bodyPath = (p: number[]) =>
  `M${n(p, 0)} ${[2, 8, 14, 20, 26, 32].map((i) => curve(p, i)).join(' ')} Q60 97 ${n(p, 0)} Z`
const crestPath = (p: number[]) => `M${n(p, 6)} ${curve(p, 8)} ${curve(p, 14)}`

// A small pointed wave beside the body: only its peak moves, so its feet stay on the base line.
const chopPath = (x: number, peak: number) =>
  `M${x - 13} 92 Q${x - 3} ${r2(peak + 12)} ${x} ${r2(peak)} Q${x + 4} ${r2(peak + 12)} ${x + 13} 92 Z`

// A point on the wave's back, part way up to the crest: where the coin floats.
function backPoint(p: number[], s: number) {
  const m = 1 - s
  const at = (o: number) =>
    m ** 3 * p[6 + o] +
    3 * m * m * s * p[8 + o] +
    3 * m * s * s * p[10 + o] +
    s ** 3 * p[12 + o]
  return { x: at(0), y: at(1) }
}

// Two blinks a little apart, never on a regular beat.
function blinkAmount(t: number) {
  const period = 4.3
  const k = Math.floor(t / period)
  const jitter = (((Math.sin(k * 51.71 + 4.2) * 43758.5453) % 1) + 1) % 1
  const d = t - (k * period + 0.8 + jitter * 2.6)
  return d >= 0 && d < 0.15 ? Math.sin((d / 0.15) * Math.PI) : 0
}

type Pose = {
  level: number
  curl: number
  roll: number
  sx: number
  sy: number
  eyes: 'open' | 'happy' | 'tired' | 'worried'
  mouth: 'smile' | 'grin' | 'o' | 'frown' | 'worried'
  coinY: number // up is negative
  coinTurn: number // 1 faces you, 0 is edge on
  splash: number // 0..1, -1 for none
  chop: number // 0..1
}

function pose(
  t: number,
  asked: MisiMood,
  start: number,
  level: number,
  energy: number,
): Pose {
  const u = Math.max(0, t - start)
  const mood =
    MISI_DURATION[asked] > 0 && u > MISI_DURATION[asked] ? 'idle' : asked
  const sway = energy * Math.sin((TAU * t) / 3.4)
  const bob = energy * Math.sin((TAU * t) / 2.7)
  const base: Pose = {
    level,
    curl: 0,
    roll: 2.4 * sway,
    sx: 1 - 0.01 * sway,
    sy: 1 + 0.018 * bob,
    eyes: 'open',
    mouth: 'smile',
    coinY: 2.2 * bob,
    coinTurn: 1,
    splash: -1,
    chop: 0,
  }
  switch (mood) {
    case 'dip': {
      const duck = bump(u, 0, 0.42)
      const back = u > 0.3 ? settle((u - 0.3) * 1.2) : 0
      return {
        ...base,
        sy: base.sy - 0.2 * duck + 0.06 * back,
        sx: base.sx + 0.06 * duck - 0.02 * back,
        mouth: u < 0.5 ? 'o' : 'smile',
        coinY: base.coinY - 5 * bump(u, 0.3, 0.8),
        splash: u > 0.08 && u < 0.85 ? between(u, 0.08, 0.85) : -1,
      }
    }
    case 'swell': {
      const crouch = bump(u, 0, 0.22)
      const rise =
        smooth(between(u, 0.12, 0.42)) * (1 - smooth(between(u, 0.9, 1.6)))
      const toss = bump(u, 0.28, 1.3)
      return {
        ...base,
        curl: 0.35 * rise,
        sy: base.sy - 0.1 * crouch + 0.1 * rise,
        sx: base.sx + 0.04 * crouch - 0.03 * rise,
        roll: base.roll + 4 * rise,
        eyes: u > 0.15 && u < 1.6 ? 'happy' : 'open',
        mouth: 'grin',
        coinY: base.coinY + 3 * crouch - 18 * toss,
        coinTurn:
          toss > 0 ? Math.abs(Math.cos(TAU * 1.5 * between(u, 0.28, 1.3))) : 1,
      }
    }
    case 'boing': {
      const w = Math.exp(-4.2 * u)
      return {
        ...base,
        roll: base.roll + 11 * w * Math.sin(17 * u),
        sy: base.sy + 0.06 * w * Math.cos(17 * u),
        eyes: u < 0.4 ? 'happy' : 'open',
        mouth: 'grin',
        coinY: base.coinY - 4 * w * Math.abs(Math.sin(9 * u)),
      }
    }
    case 'low':
      return {
        ...base,
        roll: 1.2 * sway,
        sy: 1 + 0.03 * energy * Math.sin((TAU * t) / 4.6),
        eyes: 'tired',
        mouth: 'frown',
        coinY: 1.2 * bob,
      }
    case 'choppy': {
      const shake = energy * Math.sin((TAU * t) / 0.9)
      return {
        ...base,
        roll: 2.6 * shake,
        sy: 1 + 0.03 * energy * Math.sin((TAU * t) / 0.7),
        eyes: 'worried',
        mouth: 'worried',
        coinY: 2.4 * energy * Math.sin((TAU * t) / 0.8),
        chop: 1,
      }
    }
    case 'proud':
      return {
        ...base,
        curl: smooth(u / 0.6),
        roll: 2.8 * sway,
        eyes: 'happy',
        mouth: 'grin',
      }
    default:
      return base
  }
}

export function MisiWave({
  t,
  mood = 'idle',
  moodStart = 0,
  level = 1,
  energy = 1,
  size = 96,
  palette = MISI_ON_WATER,
  id = 'misi-wave',
  className,
}: MisiWaveProps) {
  const p = pose(t, mood, moodStart, level, energy)
  const pts = outline(p.level, p.curl, p.roll)
  const body = bodyPath(pts)
  const tall = mix(clamp(p.level) ** 0.85, 1, p.curl)
  const clip = `${id}-body`

  // The face rides up with the water and leans a little with the crest.
  const fx = 55 + p.roll * 0.4 * tall
  const fy = mix(79, 62, tall)
  const shut = 1 - 0.9 * blinkAmount(t) * energy
  const seat = backPoint(pts, 0.6)
  const squash = (y: number) => BASE + (y - BASE) * p.sy
  const coin = { x: seat.x - 5, y: squash(seat.y) - 14 + p.coinY }

  return (
    <svg
      aria-hidden
      viewBox="0 -18 120 116"
      width={size}
      height={r2((size * 116) / 120)}
      overflow="visible"
      className={className}
    >
      <defs>
        <clipPath id={clip}>
          <path d={body} />
        </clipPath>
      </defs>

      {p.chop > 0 && (
        <g
          fill={palette.body}
          stroke={palette.line}
          strokeWidth={2.4}
          strokeLinejoin="round"
        >
          <path d={chopPath(10, 75 + 2 * energy * Math.sin(t * 7))} />
          <path d={chopPath(110, 76 + 2 * energy * Math.sin(t * 7 + 2))} />
        </g>
      )}

      <g
        transform={`translate(60 ${BASE}) scale(${r2(p.sx)} ${r2(p.sy)}) translate(-60 ${-BASE})`}
      >
        <path d={body} fill={palette.body} />
        <g clipPath={`url(#${clip})`}>
          <path
            d="M0 89 C20 80 34 90 56 87 S96 80 120 88 V100 H0 Z"
            fill={palette.depth}
            opacity={0.4}
          />
          <path
            d={crestPath(pts)}
            fill="none"
            stroke={palette.foam}
            strokeWidth={r2(mix(8, 15, tall))}
            strokeLinecap="round"
          />
        </g>
        <path
          d={body}
          fill="none"
          stroke={palette.line}
          strokeWidth={2.6}
          strokeLinejoin="round"
        />
        <g transform={`translate(${r2(fx)} ${r2(fy)})`}>
          <Face eyes={p.eyes} mouth={p.mouth} shut={shut} palette={palette} />
        </g>
      </g>

      {p.splash >= 0 && (
        <g fill={palette.foam} opacity={r2(1 - p.splash ** 2)}>
          {[
            [-1, 20, 15],
            [-1, 11, 9],
            [1, 20, 15],
            [1, 11, 9],
          ].map(([side, far, up], i) => (
            <circle
              key={i}
              cx={r2((side < 0 ? 26 : 96) + side * far * p.splash)}
              cy={r2(80 - up * 2 * Math.sin(Math.PI * p.splash) + 8 * p.splash)}
              r={i % 2 ? 2 : 2.9}
            />
          ))}
        </g>
      )}

      <g transform={`translate(${r2(coin.x)} ${r2(coin.y)})`}>
        <ellipse
          rx={r2(Math.max(1.4, 7 * p.coinTurn))}
          ry={7}
          fill={palette.coin}
          stroke={palette.coinEdge}
          strokeWidth={1.8}
        />
        {p.coinTurn > 0.5 && (
          <ellipse
            rx={r2(3.6 * p.coinTurn)}
            ry={3.6}
            fill="none"
            stroke={palette.coinEdge}
            strokeWidth={1.2}
            opacity={0.6}
          />
        )}
      </g>
    </svg>
  )
}

function Face({
  eyes,
  mouth,
  shut,
  palette,
}: {
  eyes: Pose['eyes']
  mouth: Pose['mouth']
  shut: number
  palette: MisiPalette
}) {
  const line = {
    fill: 'none',
    stroke: palette.face,
    strokeWidth: 2.6,
    strokeLinecap: 'round' as const,
  }
  const open = eyes === 'tired' ? 3 : 4.8
  return (
    <>
      <ellipse
        cx={-17}
        cy={6.5}
        rx={4}
        ry={2.8}
        fill={palette.cheek}
        opacity={0.95}
      />
      <ellipse
        cx={17}
        cy={6.5}
        rx={4}
        ry={2.8}
        fill={palette.cheek}
        opacity={0.95}
      />
      {eyes === 'happy' && (
        <path d="M-13 1.5 q4 -6 8 0 M5 1.5 q4 -6 8 0" {...line} />
      )}
      {eyes !== 'happy' && (
        <g fill={palette.face}>
          <ellipse cx={-9} rx={3.6} ry={r2(open * shut)} />
          <ellipse cx={9} rx={3.6} ry={r2(open * shut)} />
        </g>
      )}
      {eyes === 'worried' && (
        <path d="M-14 -6.5 l7 -3 M14 -6.5 l-7 -3" {...line} strokeWidth={2.2} />
      )}
      {eyes === 'tired' && (
        <path
          d="M-13.5 -5 l7 -2.6 M13.5 -5 l-7 -2.6"
          {...line}
          strokeWidth={2.1}
        />
      )}
      {mouth === 'smile' && <path d="M-4.5 7 q4.5 4.5 9 0" {...line} />}
      {mouth === 'grin' && (
        <path
          d="M-5.5 6 q5.5 8 11 0 z"
          fill={palette.face}
          stroke={palette.face}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      )}
      {mouth === 'o' && (
        <ellipse cy={8.5} rx={2.3} ry={2.8} {...line} strokeWidth={2.2} />
      )}
      {mouth === 'frown' && <path d="M-4 9.5 q4 -3 8 0" {...line} />}
      {mouth === 'worried' && (
        <path d="M-5.5 9.5 q2.75 -4 5.5 -1 t5.5 -1" {...line} />
      )}
    </>
  )
}
