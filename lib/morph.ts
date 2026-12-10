import { flushSync } from 'react-dom'

/**
 * Shared-element transition: the brand icon and title glide from one place to another
 * (list row ⇄ login detail) with the View Transitions API. Both ends mark their parts with
 * data-morph="icon" and data-morph="title"; names are set only for the duration of one
 * transition, so they never clash. Without the API, or with reduced motion, the update simply
 * happens as before.
 */
const NAMES = ['entry-icon', 'entry-title'] as const
type TransitionDocument = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } }

const partsOf = (root: ParentNode | null | undefined) => root ? [root.querySelector<HTMLElement>('[data-morph="icon"]'), root.querySelector<HTMLElement>('[data-morph="title"]')] : []
function setNames(parts: (HTMLElement | null)[], on: boolean) {
  parts.forEach((part, index) => { if (part) part.style.viewTransitionName = on ? NAMES[index] : '' })
}

export const canMorph = () => typeof document !== 'undefined' && 'startViewTransition' in document && !matchMedia('(prefers-reduced-motion: reduce)').matches

let running = false
export function morph(from: ParentNode | null | undefined, update: () => void, to: () => ParentNode | null | undefined) {
  const source = partsOf(from)
  if (running || !canMorph() || !source.some(part => part?.isConnected)) { update(); return }
  running = true
  setNames(source, true)
  let target: (HTMLElement | null)[] = []
  const root = document.documentElement
  root.dataset.morph = ''
  const transition = (document as TransitionDocument).startViewTransition!(() => {
    flushSync(update)
    setNames(source, false)
    target = partsOf(to())
    setNames(target, true)
  })
  void transition.finished.catch(() => undefined).finally(() => {
    setNames(target, false)
    setNames(source, false)
    running = false
    // The detail fields finish fading up a little after the glide.
    setTimeout(() => { if (!running) delete root.dataset.morph }, 400)
  })
}
