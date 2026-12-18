export type MisiMood =
  | 'idle' // rolls gently, the coin bobbing above
  | 'dip' // a spend saved: ducks, splashes, the coin drops and bounces
  | 'swell' // money in: rises up and tosses the coin
  | 'boing' // a tap: a wobble
  | 'low' // nearly spent: a low ripple, calm smile
  | 'choppy' // over the plan: short waves, a surprised face
  | 'proud' // a day closed or a streak kept: curls right over, eyes smiling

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

export function unit(value: number, fallback = 1) {
  return Number.isFinite(value) ? Math.max(0, Math.min(value, 1)) : fallback
}

export function canRest(
  mood: MisiMood,
  elapsed: number,
  energy: number,
  remaining: number,
) {
  // Proud needs to finish curling even when idle motion is disabled.
  return (
    elapsed >= (mood === 'proud' ? 0.6 : MISI_DURATION[mood]) &&
    energy < 0.01 &&
    Math.abs(remaining) < 0.001
  )
}
