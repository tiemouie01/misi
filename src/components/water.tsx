import { cn } from '#/lib/utils'

/** Interleaved curves like the engraving on a banknote. Bundle the fine lines
 * into one path so each glass snapshot only has a few elements to measure. */
function engraving(count: number, curve: (t: number) => string) {
  // Tenths of a viewBox unit are enough, including on high-density screens.
  return Array.from({ length: count }, (_, i) =>
    curve(i / (count - 1)).replace(/\.([0-9])[0-9]+/g, '.$1'),
  ).join(' ')
}

const crest = (t: number) =>
  `M-20 ${510 + 240 * t} C420 ${970 - 295 * t} 820 ${370 + 370 * t} 1070 ${392 - 65 * t} S1380 ${180 + 340 * t} 1500 ${35 + 210 * t}`

const swell = (t: number) =>
  `M-20 ${708 + t * 150} C410 ${284 + t * 580} 755 ${1030 - t * 330} 1140 ${565 + t * 88} S1380 ${40 + t * 430} 1500 ${78 + t * 400}`

const surface = (t: number) =>
  `M-20 ${112 + 180 * t} C390 ${-246 + 280 * t} 725 ${428 - 320 * t} 1130 ${55 + 40 * t} S1400 50 1500 -50`

const crestLines = engraving(32, crest)
const swellLines = engraving(22, swell)
const surfaceLines = engraving(16, surface)

/** Scroll with the document so glass can sample the artwork once and stay
 * idle. The second current reaches the foot of long pages without tiling. */
export function WaterWaves({ crestClassName }: { crestClassName?: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-1 overflow-hidden text-(--water-light) dark:opacity-75"
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        className={cn(
          'absolute inset-x-0 top-0 h-[clamp(44rem,68vw,68rem)] w-full max-sm:top-28 max-sm:opacity-70 [mask-image:linear-gradient(black_80%,transparent)]',
          crestClassName,
        )}
        fill="none"
        stroke="currentColor"
      >
        <path d={surfaceLines} opacity=".1" strokeWidth=".85" />
        <path
          d={`${crest(0)} V900 H-20Z`}
          stroke="none"
          fill="var(--water-current)"
          opacity=".12"
        />
        <path d={crestLines} opacity=".24" strokeWidth=".88" />
        <path d={crest(0)} opacity=".56" strokeWidth="1.6" />
        <path
          d={`${swell(0)} V900 H-20Z`}
          stroke="none"
          fill="var(--water-deep)"
          opacity=".26"
        />
        <path d={swellLines} opacity=".17" strokeWidth=".9" />
        <path
          d={swell(0)}
          stroke="var(--water-foam)"
          opacity=".42"
          strokeWidth="1.4"
        />
      </svg>
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-[min(48%,56rem)] w-full"
        fill="none"
        stroke="currentColor"
      >
        <g transform="translate(1440 155) scale(-1 .92)" opacity=".12">
          <path d={swellLines} />
          <path d={crestLines} />
        </g>
      </svg>
    </div>
  )
}
