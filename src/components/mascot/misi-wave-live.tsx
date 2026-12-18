/**
 * The live wave. It rests: it moves for a few seconds after something happens
 * (it appears, the mood or level changes, a tap, the pointer coming over it),
 * settles into a calm pose, then stops drawing until the next thing. Off
 * screen or under prefers-reduced-motion it doesn't animate at all.
 *
 * It's decorative and hidden from screen readers, so the words beside it must
 * carry the meaning.
 */

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { canRest, unit } from './motion'
import { MISI_DURATION, MisiWave } from './misi-wave'
import type { MisiMood, MisiPalette } from './misi-wave'

export type WaveHandle = { play: (reaction: 'dip' | 'swell') => void }

export type MisiWaveLiveProps = {
  ref?: React.Ref<WaveHandle>
  mood?: MisiMood
  moodKey?: number // bump to replay the same mood
  level?: number
  size?: number
  palette?: MisiPalette
  reducedMotion?: boolean
  restAfter?: number // seconds of movement before it settles
  className?: string
}

export function MisiWaveLive({
  ref: handle,
  mood = 'idle',
  moodKey = 0,
  level = 1,
  size = 96,
  palette,
  reducedMotion = false,
  restAfter = 5,
  className,
}: MisiWaveLiveProps) {
  level = unit(level)
  size = Number.isFinite(size) && size > 0 ? size : 96
  restAfter = Number.isFinite(restAfter) ? Math.max(0, restAfter) : 5
  const ref = useRef<HTMLDivElement>(null)
  const want = useRef({ mood, level })
  const run = useRef({
    t: 0,
    mood,
    start: 0,
    level,
    energy: 0,
    quietAt: 0,
    raf: 0,
    last: 0,
    visible: false,
    still: false,
  })
  const [frame, setFrame] = useState({ t: 0, mood, start: 0, level, energy: 0 })

  const wake = useCallback(
    (play?: MisiMood) => {
      const r = run.current
      if (play) {
        r.mood = play
        r.start = r.t
      }
      const show = () =>
        setFrame({
          t: r.t,
          mood: r.mood,
          start: r.start,
          level: r.level,
          energy: r.energy,
        })
      if (r.still) {
        cancelAnimationFrame(r.raf)
        r.raf = 0
        // Reduced motion: straight to the settled pose of the mood asked for.
        Object.assign(r, {
          mood: want.current.mood,
          level: want.current.level,
          energy: 0,
          t: r.start + 10,
        })
        show()
        return
      }
      r.quietAt = r.t + restAfter
      if (r.raf || !r.visible) return
      r.last = performance.now()
      const tick = (now: number) => {
        const dt = Math.max(0, Math.min(0.05, (now - r.last) / 1000))
        r.last = now
        r.t += dt
        const hold = MISI_DURATION[r.mood]
        if (hold > 0 && r.t - r.start > hold) {
          r.mood =
            want.current.mood === r.mood || MISI_DURATION[want.current.mood] > 0
              ? 'idle'
              : want.current.mood
          r.start = r.t
        }
        r.level += (want.current.level - r.level) * (1 - Math.exp(-3.2 * dt))
        r.energy +=
          ((r.t < r.quietAt ? 1 : 0) - r.energy) * (1 - Math.exp(-2.4 * dt))
        const done =
          r.t > r.quietAt &&
          canRest(r.mood, r.t - r.start, r.energy, want.current.level - r.level)
        if (done) r.energy = 0
        show()
        r.raf = done || !r.visible ? 0 : requestAnimationFrame(tick)
      }
      r.raf = requestAnimationFrame(tick)
    },
    [restAfter],
  )

  useEffect(() => {
    want.current = { ...want.current, level }
    queueMicrotask(() => wake())
  }, [level, wake])

  useEffect(() => {
    want.current = { ...want.current, mood }
    queueMicrotask(() => wake(mood))
  }, [mood, moodKey, wake])

  useEffect(() => {
    const r = run.current
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const motion = () => {
      r.still = reducedMotion || mq.matches
      wake()
    }
    const io = new IntersectionObserver(([e]) => {
      r.visible = e.isIntersecting
      if (r.visible) wake()
      else {
        cancelAnimationFrame(r.raf)
        r.raf = 0
      }
    })
    if (ref.current) io.observe(ref.current)
    mq.addEventListener('change', motion)
    queueMicrotask(motion)
    return () => {
      io.disconnect()
      mq.removeEventListener('change', motion)
      cancelAnimationFrame(r.raf)
      r.raf = 0
    }
  }, [wake, reducedMotion])

  useImperativeHandle(handle, () => ({ play: wake }), [wake])

  // A tap wobbles it, but never cuts a splash or a toss short.
  const tap = () => {
    const m = run.current.mood
    wake(m === 'dip' || m === 'swell' ? undefined : 'boing')
  }

  return (
    <div
      ref={ref}
      aria-hidden
      className={className}
      data-mood={frame.mood}
      data-resting={frame.energy === 0}
      style={{
        width: `var(--wave-width, ${size}px)`,
        aspectRatio: '120 / 116',
        touchAction: 'manipulation',
        // Isolate SVG repaints from the glass and water behind the wave.
        contain: 'layout paint',
        transform: 'translateZ(0)',
      }}
      onClick={tap}
      onPointerEnter={(e) => e.pointerType === 'mouse' && wake()}
    >
      <MisiWave
        className="size-full"
        t={frame.t}
        mood={frame.mood}
        moodStart={frame.start}
        level={frame.level}
        energy={frame.energy}
        size={size}
        palette={palette}
      />
    </div>
  )
}
