'use client'
import { t } from '@/lib/i18n'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { KeyRound, Trash2, X } from 'lucide-react'
import type { Entry } from '@/lib/types'
import { groupLogins, loginDomain, type LoginSort } from '@/lib/vault-list'
import { hapticThreshold } from '@/lib/native'
import { cn } from '@/lib/utils'
import { CopyButton } from './copy-button'
import { BrandTile } from './brand-tile'
import { useTotp } from './totp'

function RowCode({ setupKey }: { setupKey: string }) {
  const totp = useTotp(setupKey)
  return totp ? <span className="shrink-0 font-mono text-[13px] tabular-nums tracking-[.06em] text-muted-foreground" aria-label={t('2FA code {p0}', { p0: totp.code })}>{totp.grouped}</span> : null
}

export type Flag = 'weak' | 'reused' | 'old'
const FLAG_LABEL: Record<Flag, string> = { weak: 'Weak password', reused: 'Reused password', old: 'Old password' }

/** Swipe gestures: right copies the password, left moves the login to the trash. */
export type SwipeActions = { onCopy: (entry: Entry) => void; onTrash: (entry: Entry) => Promise<unknown> }

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const EASE = 'cubic-bezier(.2,0,0,1)'
const HINT_KEY = 'vault.swipeHint'
// The first-row nudge plays once per app start, not again for every login added after it.
let nudged = false

export function LoginList({ entries, sort, timeout, selectedId, flags, onOpen, swipe }: { entries: Entry[]; sort: LoginSort; timeout: number; selectedId?: string; flags: Map<string, Flag>; onOpen: (entry: Entry, source: HTMLElement) => void; swipe?: SwipeActions }) {
  const groups = sort === 'title' ? [{ label: 'All', entries }] : groupLogins(entries, sort)
  const list = useRef<HTMLDivElement>(null)
  // After a swipe to the trash the rows below slide up into the gap (FLIP, transforms only).
  const before = useRef<Map<string, number> | null>(null)
  useLayoutEffect(() => {
    const previous = before.current
    if (!previous || !list.current) return
    before.current = null
    for (const element of list.current.querySelectorAll<HTMLElement>('[data-flip]')) {
      const top = previous.get(element.dataset.flip!)
      const delta = top === undefined ? 0 : top - element.getBoundingClientRect().top
      if (delta) element.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: 260, easing: EASE })
    }
  })
  async function trash(entry: Entry) {
    if (!swipe || !list.current) return
    if (!reducedMotion()) before.current = new Map([...list.current.querySelectorAll<HTMLElement>('[data-flip]')].map(element => [element.dataset.flip!, element.getBoundingClientRect().top]))
    try { await swipe.onTrash(entry) } finally { before.current = null }
  }
  const [hint, setHint] = useState(() => { try { return localStorage.getItem(HINT_KEY) !== 'seen' } catch { return false } })
  const dismissHint = () => { setHint(false); try { localStorage.setItem(HINT_KEY, 'seen') } catch { /* private mode: shows again next time */ } }
  const showHint = Boolean(swipe) && hint && entries.length > 0
  let first = true
  return <div ref={list} className="flex flex-col gap-3">
    {showHint && <div role="note" className="swipe-hint flex items-center gap-3 rounded-2xl bg-secondary/70 px-4 py-2.5 text-sm">
      <span className="flex-1 leading-snug">{t('Swipe a login right to copy its password, left to move it to the trash.')}</span>
      <button type="button" className="-my-1 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary" aria-label={t('Got it, hide this tip')} onClick={dismissHint}><X className="size-4" /></button>
    </div>}
    {groups.map(group => <section key={group.label} aria-label={t('Group {p0}', { p0: group.label })} className="flex flex-col gap-0.5">
      {groups.length > 1 && <h2 data-flip={`group-${group.label}`} className="px-3 pb-1 text-xs font-medium text-muted-foreground">{t(group.label)}</h2>}
      <ul className="flex flex-col gap-0.5">
        {group.entries.map(entry => {
          const flag = flags.get(entry.id)
          const row = <>
            <button type="button" data-entry-row={entry.id} onClick={event => onOpen(entry, event.currentTarget)} aria-label={t('Open {p0}, {p1}', { p0: entry.title, p1: entry.username || 'no username' })} className="flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
              <span data-morph="icon" className="flex shrink-0"><BrandTile entry={entry} /></span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium leading-snug"><span data-morph="title" className="inline-block max-w-full truncate align-top">{entry.title}</span></span>
                <span className="truncate text-sm text-muted-foreground">{entry.username || loginDomain(entry.url) || t(entry.category)}</span>
              </span>
              {flag && <span title={t(FLAG_LABEL[flag])} className={cn('size-2 shrink-0 rounded-full', flag === 'weak' ? 'bg-destructive' : 'bg-[var(--warning)]')}><span className="sr-only">{FLAG_LABEL[flag]}</span></span>}
              {entry.totp && <RowCode setupKey={entry.totp} />}
              {entry.favorite && <span className="sr-only">{t('Favorite')}</span>}
            </button>
            <CopyButton compact className="mr-1.5 shrink-0 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100" value={entry.password} label={t('password')} context={`${entry.title}, ${entry.username}`} password timeout={timeout} />
          </>
          const nudge = showHint && first
          first = false
          return swipe
            ? <SwipeRow key={entry.id} entry={entry} selected={entry.id === selectedId} canCopy={Boolean(entry.password)} nudge={nudge} onCopy={() => { swipe.onCopy(entry); if (hint) dismissHint() }} onTrash={() => { if (hint) dismissHint(); return trash(entry) }}>{row}</SwipeRow>
            : <li key={entry.id} data-flip={entry.id} aria-current={entry.id === selectedId} className="list-row group flex min-w-0 items-center rounded-2xl transition-colors hover:bg-secondary/60">{row}</li>
        })}
      </ul>
    </section>)}
  </div>
}

/**
 * One login row that follows a horizontal finger. Vertical scrolling stays with the browser
 * (touch-action: pan-y); the direction is decided after the first 8 px. Past 40 % of the width
 * the action arms with a haptic tick; releasing there runs it, anywhere else snaps back.
 */
function SwipeRow({ entry, selected, canCopy, nudge, onCopy, onTrash, children }: { entry: Entry; selected: boolean; canCopy: boolean; nudge: boolean; onCopy: () => void; onTrash: () => Promise<unknown>; children: ReactNode }) {
  const row = useRef<HTMLLIElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ id: number; x: number; y: number; dx: number; mode: 'pending' | 'swipe' | 'scroll'; armed: boolean } | null>(null)
  const swiped = useRef(false)
  const [side, setSide] = useState<'copy' | 'trash' | null>(null)
  const [armed, setArmed] = useState(false)
  const move = (x: number, animate: boolean) => {
    const element = content.current
    if (!element) return
    element.style.transition = animate && !reducedMotion() ? t('transform .26s {EASE}', { EASE }) : 'none'
    element.style.transform = x ? `translate3d(${x}px,0,0)` : ''
  }
  const settle = useRef(0)
  // Snap back, then hide the action layers so no colour peeks out at the rounded corners.
  const snapBack = () => { move(0, true); setArmed(false); clearTimeout(settle.current); settle.current = window.setTimeout(() => setSide(null), reducedMotion() ? 0 : 260) }
  const reset = () => { snapBack(); gesture.current = null }
  // First time the list has entries: the first row shows both sides once.
  useLayoutEffect(() => {
    if (!nudge || nudged || reducedMotion() || !content.current) return
    const element = content.current
    let current: Animation | null = null, cancelled = false
    // Right (copy) and back, then left (trash) and back; each layer shows only during its half.
    const peek = (side: 'copy' | 'trash', delay: number, next?: () => void) => {
      setSide(side)
      current = element.animate([{ transform: 'none' }, { transform: `translateX(${side === 'copy' ? 56 : -56}px)` }, { transform: 'none' }], { duration: 1000, delay, easing: EASE })
      current.onfinish = () => { if (cancelled) return; if (next) next(); else { nudged = true; setSide(null) } }
    }
    const start = window.setTimeout(() => peek('copy', 0, () => peek('trash', 0)), 600)
    return () => { cancelled = true; clearTimeout(start); current?.cancel(); setSide(null) }
  }, [nudge])
  return <li ref={row} data-flip={entry.id} aria-current={selected} className="list-row swipe-row group relative flex min-w-0 overflow-hidden rounded-2xl"
    onPointerDown={event => {
      if (event.pointerType !== 'touch' || gesture.current) return
      swiped.current = false
      clearTimeout(settle.current)
      gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, mode: 'pending', armed: false }
    }}
    onPointerMove={event => {
      const state = gesture.current
      if (!state || state.id !== event.pointerId || state.mode === 'scroll') return
      const dx = event.clientX - state.x, dy = event.clientY - state.y
      if (state.mode === 'pending') {
        if (Math.hypot(dx, dy) < 8) return
        if (Math.abs(dy) >= Math.abs(dx)) { state.mode = 'scroll'; return }
        state.mode = 'swipe'
        swiped.current = true
        row.current?.setPointerCapture(event.pointerId)
      }
      const width = row.current?.offsetWidth ?? 1
      const x = Math.max(-width, Math.min(dx > 0 && !canCopy ? width * .2 : width, dx))
      state.dx = x
      move(x, false)
      setSide(x > 0 ? 'copy' : x < 0 ? 'trash' : null)
      const nowArmed = Math.abs(x) > width * .4 && (x < 0 || canCopy)
      if (nowArmed !== state.armed) { state.armed = nowArmed; setArmed(nowArmed); if (nowArmed) void hapticThreshold() }
    }}
    onPointerUp={event => {
      const state = gesture.current
      if (!state || state.id !== event.pointerId) return
      if (state.mode !== 'swipe' || !state.armed) { reset(); return }
      gesture.current = null
      if (state.dx > 0) { onCopy(); snapBack(); return }
      const width = row.current?.offsetWidth ?? 0
      const out = !reducedMotion()
      move(-width, out)
      const done = () => { void onTrash().catch(() => undefined).finally(() => { if (row.current?.isConnected) { move(0, false); setArmed(false); setSide(null) } }) }
      if (out) window.setTimeout(done, 200); else done()
    }}
    onPointerCancel={() => { if (gesture.current) reset() }}
    onClickCapture={event => { if (swiped.current) { event.preventDefault(); event.stopPropagation(); swiped.current = false } }}>
    <span aria-hidden="true" className="swipe-action swipe-copy" data-show={side === 'copy' || undefined} data-armed={(armed && side === 'copy') || undefined}><KeyRound className="size-[18px]" />{t('Copy password')}</span>
    <span aria-hidden="true" className="swipe-action swipe-trash" data-show={side === 'trash' || undefined} data-armed={(armed && side === 'trash') || undefined}>{t('Trash')}<Trash2 className="size-[18px]" /></span>
    <div ref={content} className="swipe-content relative flex min-w-0 flex-1 items-center rounded-2xl">{children}</div>
  </li>
}
