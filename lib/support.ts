/**
 * The occasional "Support VAULT" note. Everything is counted on this device only, in a small
 * plain record (dates and counts, nothing from the vault): no network, no tracking.
 *
 * Stage A, frequent users: at least 30 unlocks within the first 14 days, shown from day 14 on.
 * Stage B, occasional users: at least 21 days since onboarding and at least 8 unlocks.
 * "Support VAULT" pauses it for a year, "Later" for 30 days, "No thanks" ends it. At most 3 times.
 */
export const SUPPORT_URL = 'https://buymeacoffee.com/amirzafer79'
export const SUPPORT_KEY = 'vault.support'
const DAY = 86_400_000

export type SupportState = {
  /** When this device started counting (onboarding, or the first unlock after updating). */
  since: number
  unlocks: number
  /** Unlocks within the first 14 days after `since`. */
  early: number
  shown: number
  pausedUntil: number
  never: boolean
}
export type SupportStage = 'frequent' | 'occasional'
export type SupportAnswer = 'support' | 'later' | 'never'

export const freshSupport = (now: number): SupportState => ({ since: now, unlocks: 0, early: 0, shown: 0, pausedUntil: 0, never: false })

export function countUnlock(state: SupportState, now: number): SupportState {
  return { ...state, unlocks: state.unlocks + 1, early: state.early + (now - state.since < 14 * DAY ? 1 : 0) }
}

/** Which note to show now, if any. */
export function supportStage(state: SupportState, now: number): SupportStage | null {
  if (state.never || state.shown >= 3 || now < state.pausedUntil) return null
  const days = (now - state.since) / DAY
  if (days >= 14 && state.early >= 30) return 'frequent'
  if (days >= 21 && state.unlocks >= 8) return 'occasional'
  return null
}

export const markShown = (state: SupportState): SupportState => ({ ...state, shown: state.shown + 1 })

export function answerSupport(state: SupportState, answer: SupportAnswer, now: number): SupportState {
  if (answer === 'never') return { ...state, never: true }
  return { ...state, pausedUntil: now + (answer === 'support' ? 365 : 30) * DAY }
}

export function supportText(stage: SupportStage, unlocks: number) {
  return stage === 'frequent'
    ? `You've unlocked VAULT ${unlocks} times. Thanks for trusting it with your passwords. VAULT stays free, open source and ad-free. If it saves you time, a coffee helps keep it that way.`
    : 'Glad VAULT is still with you. It\'s free and made by one person. If you\'d like to support it, you can buy me a coffee.'
}

/** Reads the record; a missing or broken one starts counting now. */
export function loadSupport(now: number): SupportState {
  try {
    const value = JSON.parse(localStorage.getItem(SUPPORT_KEY) ?? 'null') as Partial<SupportState> | null
    if (value && typeof value.since === 'number') return { ...freshSupport(now), ...value }
  } catch { /* unreadable: start over */ }
  return freshSupport(now)
}
export function saveSupport(state: SupportState) {
  try { localStorage.setItem(SUPPORT_KEY, JSON.stringify(state)) } catch { /* private mode: no note, no harm */ }
}
