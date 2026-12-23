'use client'
import { t } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState } from 'react'
import { groupCode, nextTotpCode, parseTotp, secondsLeft, totpCode } from '@/lib/totp'
import { cn } from '@/lib/utils'

/** The current and the next code for a setup key, refreshed every second. Null while the key is missing or invalid. */
export function useTotp(setupKey: string | undefined) {
  const config = useMemo(() => parseTotp(setupKey), [setupKey])
  const [state, setState] = useState<{ code: string; next: string; left: number } | null>(null)
  useEffect(() => {
    if (!config) { setState(null); return }
    let alive = true
    let last = -1
    const tick = () => {
      const now = Date.now()
      const counter = Math.floor(now / 1000 / config.period)
      const left = secondsLeft(config.period, now)
      if (counter === last) { setState(current => current && { ...current, left }); return }
      last = counter
      void Promise.all([totpCode(config, now), nextTotpCode(config, now)]).then(([code, next]) => { if (alive) setState({ code, next, left }) })
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => { alive = false; clearInterval(timer) }
  }, [config])
  return state && config ? { code: state.code, grouped: groupCode(state.code), next: groupCode(state.next), left: state.left, period: config.period } : null
}

/** "Next 123 456", small and muted, so nobody types a code that is about to expire. */
export function NextCode({ code, className }: { code: string; className?: string }) {
  return <span className={cn('whitespace-nowrap font-mono text-xs tabular-nums', className)} aria-label={t('Next code {code}', { code })}><span className="font-sans">{t('Next@@code')}</span> {code}</span>
}

const WAVELENGTH = 14
const WAVE_WIDTH = 1400
// One long sine path, drawn once. It only ever moves with transforms.
const WAVE_PATH = (() => {
  let d = ''
  for (let x = 0; x <= WAVE_WIDTH + WAVELENGTH; x += 2) d += `${x ? 'L' : 'M'}${x} ${(7 + 2.6 * Math.sin(x / WAVELENGTH * 2 * Math.PI)).toFixed(2)}`
  return d
})()

/**
 * A wavy line that shrinks over the code's lifetime and turns to the destructive colour
 * in the last 5 seconds. The visible length is a clip that slides with translateX while the wave
 * inside slides back, so only transforms change per frame. Runs only while on screen;
 * with reduced motion it stays still and steps once a second.
 */
export function WaveCountdown({ left, period, className }: { left: number; period: number; className?: string }) {
  const clip = useRef<HTMLSpanElement>(null)
  const inner = useRef<HTMLSpanElement>(null)
  const wave = useRef<SVGSVGElement>(null)
  const [moving, setMoving] = useState(false)
  useEffect(() => {
    const element = clip.current
    if (!element) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0, visible = false
    const paint = (fraction: number, phase: number) => {
      const shift = (1 - fraction) * 100
      clip.current!.style.transform = `translateX(-${shift}%)`
      inner.current!.style.transform = `translateX(${shift}%)`
      wave.current!.style.transform = `translateX(-${phase}px)`
    }
    const loop = () => {
      const now = Date.now()
      const fraction = (period * 1000 - now % (period * 1000)) / (period * 1000)
      paint(fraction, (now / 40) % WAVELENGTH)
      frame = requestAnimationFrame(loop)
    }
    const sync = () => {
      cancelAnimationFrame(frame)
      const run = visible && !reduce.matches
      setMoving(run)
      if (run) frame = requestAnimationFrame(loop)
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    observer.observe(element.parentElement!)
    reduce.addEventListener('change', sync)
    return () => { cancelAnimationFrame(frame); observer.disconnect(); reduce.removeEventListener('change', sync) }
  }, [period])
  // Reduced motion (or off screen): the length follows the whole seconds, nothing flows.
  useEffect(() => {
    if (moving || !clip.current) return
    const shift = (1 - left / period) * 100
    clip.current.style.transform = `translateX(-${shift}%)`
    inner.current!.style.transform = `translateX(${shift}%)`
    wave.current!.style.transform = ''
  }, [moving, left, period])
  const low = left <= 5
  return <span className={cn('wave-countdown', className)} data-low={low || undefined} role="timer" aria-label={t('Changes in {left} seconds', { left })}>
    <span className="wave-countdown-track" aria-hidden="true" />
    <span ref={clip} className="wave-countdown-clip" aria-hidden="true"><span ref={inner} className="wave-countdown-inner">
      <svg ref={wave} width={WAVE_WIDTH + WAVELENGTH} height="14" viewBox={`0 0 ${WAVE_WIDTH + WAVELENGTH} 14`}><path d={WAVE_PATH} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span></span>
  </span>
}

/** A small ring that empties as the code runs out, with the seconds in the middle. */
export function CountdownRing({ left, period, size = 34, className }: { left: number; period: number; size?: number; className?: string }) {
  const r = size / 2 - 3, c = 2 * Math.PI * r
  const low = left <= 5
  return <span className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }} role="timer" aria-label={t('Changes in {left} seconds', { left })}>
    <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity=".16" strokeWidth="3" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={low ? 'var(--destructive)' : 'var(--primary)'} strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - left / period)} className="transition-[stroke-dashoffset] duration-1000 ease-linear" />
    </svg>
    <span className="text-[11px] font-medium tabular-nums" aria-hidden="true">{left}</span>
  </span>
}
