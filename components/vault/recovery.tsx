'use client'
import { t } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Check, Delete, Eye, EyeOff } from 'lucide-react'
import { hapticTap } from '@/lib/native'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** The 24 words in reading order. Numbered because the order matters. */
export function PhraseGrid({ phrase, hidden = false }: { phrase: string; hidden?: boolean }) {
  return <ol className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3" aria-label={t('Recovery phrase, 24 words')}>
    {phrase.split(' ').map((word, index) => <li key={index} className="flex min-h-10 items-center gap-2.5 rounded-lg border border-border bg-background/60 px-3 font-mono text-sm">
      <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index + 1}</span>
      <span className={cn('select-text', hidden && 'blur-sm select-none')}>{word}</span>
    </li>)}
  </ol>
}

/** Three random positions the person must fill in, to prove the phrase was written down. */
export function usePhraseCheck(phrase: string) {
  const positions = useMemo(() => {
    const picks = new Set<number>()
    const random = new Uint32Array(8)
    while (picks.size < 3) { crypto.getRandomValues(random); for (const value of random) { if (picks.size < 3) picks.add(value % 24) } }
    return [...picks].sort((a, b) => a - b)
  }, [phrase])
  const [answers, setAnswers] = useState<string[]>(['', '', ''])
  const words = phrase.split(' ')
  const correct = positions.every((position, index) => answers[index].trim().toLowerCase() === words[position])
  return { positions, answers, setAnswer: (index: number, value: string) => setAnswers(current => current.map((answer, i) => i === index ? value : answer)), correct }
}

export function PhraseCheck({ check }: { check: ReturnType<typeof usePhraseCheck> }) {
  return <div className="grid gap-3 sm:grid-cols-3">
    {check.positions.map((position, index) => <label key={position} className="flex flex-col gap-1.5 text-sm">
      <span className="text-muted-foreground">{t('Word')}{' '}{position + 1}</span>
      <Input value={check.answers[index]} onChange={event => check.setAnswer(index, event.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="font-mono" aria-label={t('Word number {p0}', { p0: position + 1 })} />
    </label>)}
  </div>
}

/**
 * A numeric field for 6 to 12 digits, for dialogs. Plain text with masked glyphs, so Android
 * shows its normal number pad instead of the system PIN keyboard.
 */
export function PinInput({ value, onChange, className, ...props }: Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & { value: string; onChange: (value: string) => void }) {
  const [visible, setVisible] = useState(false)
  return <div className="relative">
    <input {...props} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={12} value={value}
      onChange={event => onChange(event.target.value.replace(/\D/g, '').slice(0, 12))}
      style={visible ? undefined : { WebkitTextSecurity: 'disc' } as React.CSSProperties}
      className={cn('h-16 w-full rounded-2xl border border-input bg-card px-14 text-center font-mono text-3xl tracking-[.35em] outline-none transition-shadow placeholder:text-muted-foreground/40 placeholder:tracking-[.2em] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40', className)} />
    <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? t('Hide PIN') : t('Show PIN')} className="absolute right-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground">{visible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}</button>
  </div>
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'done'] as const

/**
 * The PIN screen's own keypad: dots for the digits typed so far and a 3 by 4 grid of keys.
 * No system keyboard opens. A hardware keyboard works too: digits, Backspace and Enter.
 */
export function PinPad({ value, onChange, onDone, label, disabled = false, error = false, doneLabel = 'Continue', minLength = 6 }: {
  value: string; onChange: (value: string) => void; onDone: () => void; label: string
  disabled?: boolean; error?: boolean; doneLabel?: string; minLength?: number
}) {
  const latest = useRef({ value, onChange, onDone, disabled, minLength })
  latest.current = { value, onChange, onDone, disabled, minLength }
  const press = (key: typeof KEYS[number]) => {
    const { value, onChange, onDone, disabled, minLength } = latest.current
    if (disabled) return
    if (key === 'back') { if (value) { void hapticTap(); onChange(value.slice(0, -1)) } return }
    if (key === 'done') { if (value.length >= minLength) onDone(); return }
    if (value.length < 12) { void hapticTap(); onChange(value + key) }
  }
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, [role="dialog"]')) return
      if (/^\d$/.test(event.key)) press(event.key as typeof KEYS[number])
      else if (event.key === 'Backspace') press('back')
      else if (event.key === 'Enter') { event.preventDefault(); press('done') }
      else return
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const slots = Math.max(6, value.length)
  const ready = value.length >= minLength
  return <div className="flex flex-col items-center gap-[clamp(1rem,4dvh,2rem)]">
    <div role="status" aria-label={value.length === 1 ? t('{label}: 1 digit', { label }) : t('{label}: {n} digits', { label, n: value.length })} data-error={error || undefined} className="pin-dots flex h-4 items-center gap-3.5">
      {Array.from({ length: slots }, (_, index) => <span key={index} className={cn('size-3 rounded-full border-[1.5px] transition-[background-color,border-color,transform] duration-100', index < value.length ? 'scale-110 border-foreground bg-foreground' : 'border-muted-foreground/50')} />)}
    </div>
    <div className="grid w-full max-w-[300px] grid-cols-3 gap-x-6 gap-y-[clamp(.375rem,1.4dvh,1rem)]" role="group" aria-label={t('{label} keypad', { label })}>
      {KEYS.map(key => {
        let content: ReactNode = key
        let aria: string | undefined
        if (key === 'back') { content = <Delete className="size-6" strokeWidth={1.8} />; aria = t('Delete last digit') }
        if (key === 'done') { content = <Check className="size-6" strokeWidth={2.2} />; aria = doneLabel }
        const special = key === 'back' || key === 'done'
        return <button key={key} type="button" aria-label={aria} disabled={disabled || (key === 'back' && !value) || (key === 'done' && !ready)} onClick={() => press(key)}
          className={cn('pin-key mx-auto flex size-[min(76px,8.6dvh)] items-center justify-center rounded-full text-[min(28px,3.8dvh)] font-normal tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-30',
            special ? 'text-foreground' : 'bg-secondary text-foreground',
            key === 'done' && ready && 'bg-primary text-primary-foreground')}>{content}</button>
      })}
    </div>
  </div>
}
