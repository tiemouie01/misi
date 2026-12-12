/** A wave line at height `y` with amplitude `amp`, repeating every `period`
 * units up to `width`. Given `bottom`, it closes into a shape filled down to
 * that height. */
function wavePath(
  y: number,
  amp: number,
  period: number,
  width: number,
  bottom?: number,
) {
  let d = `M0 ${y} Q${period / 4} ${y - 2 * amp} ${period / 2} ${y}`
  for (let x = period; x <= width; x += period / 2) d += ` T${x} ${y}`
  return bottom === undefined ? d : `${d} V${bottom} H0 Z`
}

const BAND_H = 220
const BACK = wavePath(40, 12, 720, 1440, BAND_H)
const CREST = wavePath(40, 12, 720, 1440)
const FRONT = wavePath(110, 20, 1440, 1440, BAND_H)

const SCENE_H = 400

/** Lit waves from the farthest to the nearest; the crests are what glass bends
 * most visibly. */
const LIT_WAVES = [
  { y: 90, amp: 22, period: 1440 },
  { y: 175, amp: 16, period: 720 },
  { y: 265, amp: 24, period: 1440 },
  { y: 350, amp: 14, period: 720 },
].map(({ y, amp, period }) => ({
  key: y,
  fill: wavePath(y, amp, period, 1440, SCENE_H),
  crest: wavePath(y, amp, period, 1440),
}))

/** Each wave is filled down to the next one: their shapes, less the overlap. */
const LIT_BANDS = LIT_WAVES.slice(1).map(
  (wave, i) => `${LIT_WAVES[i].fill} ${wave.fill}`,
)

/** How far apart the stretches of lit water are down the page, and how many:
 * past the last one a page is all deep water. */
const STRETCH = 620
const STRETCHES = Array.from({ length: 10 }, (_, i) => i)

const BUBBLES = [
  'top-24 left-[58%] size-44',
  'top-72 right-[7%] size-24',
  'top-[30rem] left-[12%] size-32',
]

/** The water under the whole page, for liquid glass to bend: lit waves and
 * bubbles down the page, and darker waves along its end. It scrolls with the
 * page and never moves by itself, so glass over it needs no new picture as the
 * page scrolls, and an idle page draws nothing. */
export function WaterWaves() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-1 overflow-hidden"
    >
      {STRETCHES.map((i) => (
        <div
          key={i}
          className="absolute inset-x-0 h-155"
          style={{ top: i * STRETCH }}
        >
          <svg
            viewBox={`0 0 1440 ${SCENE_H}`}
            preserveAspectRatio="none"
            className={
              i % 2
                ? 'absolute top-40 -left-1/4 h-100 w-[150%]'
                : 'absolute top-24 left-0 h-100 w-full'
            }
          >
            {LIT_BANDS.map((band) => (
              <path
                key={band}
                d={band}
                fillRule="evenodd"
                className="fill-(--lit-wave)"
              />
            ))}
            {LIT_WAVES.map((wave) => (
              <path
                key={wave.key}
                d={wave.crest}
                className="fill-none stroke-(--lit-crest)"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {BUBBLES.map((place) => (
            <span
              key={place}
              className={`absolute rounded-full bg-[radial-gradient(circle_at_35%_30%,var(--lit-bubble),transparent_78%)] ${place}`}
            />
          ))}
        </div>
      ))}
      <svg
        viewBox={`0 0 1440 ${BAND_H}`}
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-[220px] w-full"
      >
        <path d={BACK} className="fill-(--wave-back)" />
        <path
          d={CREST}
          className="fill-none stroke-(--wave-crest)"
          strokeWidth={2}
        />
        <path d={FRONT} className="fill-(--wave-front)" />
      </svg>
    </div>
  )
}
