'use client'
import { t } from '@/lib/i18n'

import { useState } from 'react'
import { Copy, Eye, EyeOff, History, Plus, RefreshCw } from 'lucide-react'
import { hapticTap } from '@/lib/native'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { CHARACTER_SETS, DEFAULT_GENERATOR, generatePassword, generatePassphrase, passphraseBits, type GeneratorOptions } from '@/lib/generator'
import { copySecret } from '@/lib/clipboard'
import { cn } from '@/lib/utils'
import { CopyButton } from './copy-button'

type Mode = 'password' | 'passphrase'
const SETS = [
  { key: 'uppercase', label: 'Uppercase', sample: 'A–Z' },
  { key: 'lowercase', label: 'Lowercase', sample: 'a–z' },
  { key: 'numbers', label: 'Numbers', sample: '0–9' },
  { key: 'symbols', label: 'Symbols', sample: '! @ # $' },
] as const

function passwordBits(options: GeneratorOptions) {
  const pool = SETS.filter(set => options[set.key]).reduce((size, set) => size + CHARACTER_SETS[set.key].length, 0)
  return Math.round(options.length * Math.log2(pool || 1))
}

/** Digits and symbols get their own colour, so look-alike characters are easy to read back. */
export function Colored({ value }: { value: string }) {
  return <>{[...value].map((char, index) => <span key={index} className={cn(/\d/.test(char) ? 'text-[var(--gen-digit)]' : /[^a-z]/i.test(char) && char !== '-' ? 'text-[var(--gen-symbol)]' : undefined)}>{char}</span>)}</>
}

export function GeneratorView({ timeout, onUse }: { timeout: number; onUse: (password: string) => void }) {
  const [mode, setMode] = useState<Mode>('password')
  const [options, setOptions] = useState(DEFAULT_GENERATOR)
  const [words, setWords] = useState(7)
  const [value, setValue] = useState(() => generatePassword())
  const [reveal, setReveal] = useState(true)
  // Only kept while this screen is open, never saved.
  const [history, setHistory] = useState<string[]>([])
  function regenerate(next = options, nextMode = mode, nextWords = words) {
    setHistory(previous => [value, ...previous.filter(item => item !== value)].slice(0, 5))
    setValue(nextMode === 'password' ? generatePassword(next) : generatePassphrase(nextWords))
  }
  const changeOptions = (next: GeneratorOptions) => { setOptions(next); regenerate(next) }
  const bits = mode === 'password' ? passwordBits(options) : passphraseBits(words)
  const rating = bits >= 100 ? t('Very strong') : bits >= 72 ? t('Strong') : bits >= 50 ? t('Fair') : t('Weak')
  const active = SETS.filter(set => options[set.key]).length

  return <div className="flex flex-col gap-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="page-heading">{t('Generator')}</h1><p className="mt-1 text-sm text-muted-foreground">{t('Made on this device with secure randomness.')}</p></div>
      <div className="segmented w-56" role="group" aria-label={t('Kind')}>{(['password', 'passphrase'] as const).map(item => <button key={item} type="button" aria-pressed={mode === item} onClick={() => { setMode(item); regenerate(options, item) }}>{item === 'password' ? t('Password') : t('Words')}</button>)}</div>
    </header>

    <section aria-label={t('Generated password')} className="gen-result relative overflow-hidden rounded-[24px] border border-border p-6 sm:p-8">
      <div className="flex min-h-28 items-center justify-center">
        <p className={cn(mode === 'passphrase' ? '[overflow-wrap:anywhere]' : 'break-all', 'text-center font-mono text-[clamp(18px,5.4vw,26px)] leading-snug tracking-wide sm:text-[32px]')} aria-live="polite">{reveal ? <Colored value={value} /> : <span aria-label={t('Hidden')}>{'•'.repeat(Math.min(value.length, 24))}</span>}</p>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 text-sm"><span className={cn('size-2 rounded-full', bits >= 72 ? 'bg-[#3fb26b]' : 'bg-[var(--warning)]')} />{rating}<span className="text-muted-foreground">· {bits} {t('bits')}</span></span>
        <span className="flex-1" />
        <Button variant="ghost" size="icon" className="rounded-full" aria-label={reveal ? t('Hide') : t('Show')} onClick={() => setReveal(!reveal)}>{reveal ? <EyeOff /> : <Eye />}</Button>
        <Button variant="outline" size="icon" className="rounded-full" aria-label={t('Generate another')} onClick={() => { void hapticTap(); regenerate() }}><RefreshCw /></Button>
        <Button className="rounded-full px-5" onClick={() => void copySecret(value, timeout)}><Copy data-icon="inline-start" />{t('Copy')}</Button>
      </div>
    </section>

    <section aria-label={t('Options')} className="form-card">
      <div className="form-row flex flex-col gap-3 px-5 py-4">
        <div className="flex items-center justify-between"><span id="length-label" className="text-sm">{mode === 'password' ? t('Length') : t('Words')}</span><span className="rounded-lg bg-secondary px-2.5 py-0.5 font-mono text-sm tabular-nums">{mode === 'password' ? options.length : words}</span></div>
        <Slider aria-labelledby="length-label" value={[mode === 'password' ? options.length : words]} min={mode === 'password' ? 8 : 6} max={mode === 'password' ? 64 : 16} step={1} onValueChange={value => { const n = Array.isArray(value) ? value[0] : value; if (mode === 'password') changeOptions({ ...options, length: n }); else { setWords(n); regenerate(options, mode, n) } }} />
      </div>
      {mode === 'password' && SETS.map(set => <label key={set.key} className="form-row flex min-h-14 cursor-pointer items-center gap-3 px-5">
        <span className="flex-1 text-sm">{t(set.label)}</span><span className="font-mono text-sm text-muted-foreground">{set.sample}</span>
        <Switch checked={options[set.key]} disabled={options[set.key] && active === 1} onCheckedChange={checked => changeOptions({ ...options, [set.key]: checked })} />
      </label>)}
      {mode === 'passphrase' && <p className="form-row px-5 py-4 text-sm leading-relaxed text-muted-foreground">{t('Random words joined by dashes. Easier to type on a phone and to remember.')}</p>}
    </section>

    <Button variant="outline" className="h-12 self-start rounded-full px-5" onClick={() => onUse(value)}><Plus data-icon="inline-start" />{t('Use in a new login')}</Button>

    {history.length > 0 && <section aria-labelledby="gen-history" className="flex flex-col gap-2">
      <h2 id="gen-history" className="flex items-center gap-2 text-sm text-muted-foreground"><History className="size-4" />{t('Earlier on this screen, not saved')}</h2>
      <ul className="form-card">{history.map(item => <li key={item} className="form-row flex items-center gap-2 px-5 py-2"><span className="min-w-0 flex-1 truncate font-mono text-sm">{reveal ? <Colored value={item} /> : '•'.repeat(16)}</span><CopyButton compact password value={item} label={t('earlier password')} timeout={timeout} /></li>)}</ul>
    </section>}
  </div>
}
