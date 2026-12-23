'use client'
import { setLanguage, t, useLanguage } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import useSWR from 'swr'
import { BIOMETRIC_KEY, biometricCancelled, biometricStatus } from '@/lib/biometric'
import { ArrowLeft, ArrowRight, Check, Fingerprint, Grid3x3, KeyRound, LockKeyhole, Moon, Plus, Sun, SunMoon, Upload, WifiOff, Vibrate } from 'lucide-react'
import { motion } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PasswordInput, StrengthMeter } from './password-input'
import { PhraseCheck, PhraseGrid, PinInput, PinPad, usePhraseCheck } from './recovery'
import type { VaultController } from '@/hooks/use-vault'
import { makeRecoveryPhrase, type UnlockMethod } from '@/lib/crypto'
import { masterPasswordProblem, pinProblem } from '@/lib/generator'
import { messageOf, type Appearance } from '@/lib/types'
import { APPEARANCE_INFO } from './appearance-picker'
import { BrandTile } from './brand-tile'
import { COPYRIGHT } from '@/lib/about'
import { hapticPreview, hapticTap, isNative, onBackStep, setHapticLevel, type HapticLevel } from '@/lib/native'
import { HapticsOffHint } from './haptics-hint'
import { cn } from '@/lib/utils'

// Onboarding steps slide in from the side they come from: forward from the right, back from the left.
let direction = 0
const enterFrom = () => ({ initial: { opacity: 0, x: direction * 36, y: direction ? 0 : 8 }, animate: { opacity: 1, x: 0, y: 0 }, transition: { duration: direction ? .34 : .2, ease: [.2, 0, 0, 1] as const } })
// Non-secret onboarding progress, so leaving the app does not start over. Never the password, PIN or phrase.
const PROGRESS_KEY = 'vault.onboarding'
// Short, neutral field names: only the step reached and three choices, nothing typed in.
type Progress = { at: Step; pin: boolean; feel: HapticLevel; leaks: boolean }
function loadProgress(): Partial<Progress> {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') as Partial<Progress> } catch { return {} }
}
const saveProgress = (progress: Progress | null) => { try { if (progress) localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); else localStorage.removeItem(PROGRESS_KEY) } catch { /* private mode */ } }

export function AuthScreen({ vault, onImport }: { vault: VaultController; onImport: () => void }) {
  return <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col">
    {vault.hasVault ? <Unlock vault={vault} onImport={onImport} /> : <Onboarding vault={vault} onImport={onImport} />}
  </div>
}

/**
 * One full-height screen, like a native app: an optional top row, a body that scrolls only when
 * it does not fit, and actions pinned to the bottom edge. The page itself never scrolls.
 */
function Screen({ top, children, footer, onSubmit, center = false }: { top?: ReactNode; children: ReactNode; footer?: ReactNode; onSubmit?: () => void; center?: boolean }) {
  const body = <>
    {top}
    <div className="-mx-5 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 pb-4 md:-mx-8 md:px-8">{center ? <div className="my-auto flex flex-col">{children}</div> : children}</div>
    {footer && <div className="flex shrink-0 flex-col gap-2 pb-[max(1.25rem,var(--safe-bottom))] pt-3">{footer}</div>}
  </>
  return onSubmit
    ? <motion.form {...enterFrom()} className="flex min-h-0 flex-1 flex-col" onSubmit={event => { event.preventDefault(); onSubmit() }}>{body}</motion.form>
    : <motion.div {...enterFrom()} className="flex min-h-0 flex-1 flex-col">{body}</motion.div>
}

function Mark({ children, small = false }: { children?: ReactNode; small?: boolean }) {
  return <div className={cn('relative mx-auto flex shrink-0 items-center justify-center bg-primary text-primary-foreground shadow-[0_18px_50px_-18px_var(--primary)]', small ? 'size-16 rounded-[21px]' : 'size-20 rounded-[26px]')}>
    {children ?? <Fingerprint className="size-11" strokeWidth={1.4} />}
  </div>
}

// ---- New vault ---------------------------------------------------------------------------

type Step = 'welcome' | 'look' | 'feel' | 'method' | 'unlock' | 'phrase' | 'check' | 'leaks'
// Phones get a vibration step; web and Windows cannot vibrate.
const stepsFor = (phone: boolean): Step[] => phone ? ['look', 'feel', 'method', 'unlock', 'phrase', 'check', 'leaks'] : ['look', 'method', 'unlock', 'phrase', 'check', 'leaks']
const HAPTIC_CHOICES: [HapticLevel, string, string][] = [['subtle', 'Subtle', 'A light click when you copy, unlock, swipe or switch tabs.'], ['strong', 'Strong', 'The same moments, firmer and longer.'], ['off', 'Off', 'No vibration. You can turn it on later in Settings.']]
const FACTS = [[LockKeyhole, 'Encrypted before anything is saved'], [WifiOff, 'Works offline, nothing is uploaded'], [Check, 'Free and open source']] as const

function Onboarding({ vault, onImport }: { vault: VaultController; onImport: () => void }) {
  const STEPS = useMemo(() => stepsFor(isNative()), [])
  const [saved] = useState(loadProgress)
  // The password, PIN and phrase are never stored, so a restored setup resumes at the unlock step at the latest.
  const [step, setStep] = useState<Step>(() => !saved.at || !STEPS.includes(saved.at) ? 'welcome' : ['phrase', 'check', 'leaks'].includes(saved.at) ? 'unlock' : saved.at)
  const [method, setMethod] = useState<UnlockMethod>(saved.pin ? 'pin' : 'password')
  const [secret, setSecret] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [withPhrase, setWithPhrase] = useState(true)
  const [leakCheck, setLeakCheck] = useState(saved.leaks ?? false)
  const [haptics, setHaptics] = useState<HapticLevel>(saved.feel ?? 'subtle')
  // Android Back goes one setup step back instead of leaving the app.
  const backRef = useRef<() => boolean>(() => false)
  useEffect(() => onBackStep(() => backRef.current()), [])
  backRef.current = () => false
  useEffect(() => { if (step !== 'welcome') saveProgress({ at: step, pin: method === 'pin', feel: haptics, leaks: leakCheck }) }, [step, method, haptics, leakCheck])
  const [pinStage, setPinStage] = useState<'enter' | 'repeat'>('enter')
  const phrase = useMemo(() => makeRecoveryPhrase(), [])
  const check = usePhraseCheck(phrase)
  const go = (next: Step) => {
    const order: Step[] = ['welcome', ...STEPS]
    direction = Math.sign(order.indexOf(next) - order.indexOf(step))
    if (direction > 0) void hapticTap()
    setError(''); setStep(next)
  }
  async function create() {
    setError('')
    try { await vault.create(secret, method, withPhrase ? phrase : null, leakCheck, haptics); saveProgress(null); setSecret(''); setConfirm('') }
    catch (cause) { setError(messageOf(cause)) }
  }

  if (step === 'welcome') return <Screen center footer={<>
    <Button size="lg" className="h-12 w-full rounded-full text-base" onClick={() => go('look')}>{t('Create a vault')}<ArrowRight data-icon="inline-end" /></Button>
    <Button size="lg" variant="ghost" className="h-12 w-full rounded-full" onClick={onImport}><Upload data-icon="inline-start" />{t('Restore a backup')}</Button>
    <p className="pt-1 text-center text-xs text-muted-foreground/70">{COPYRIGHT.replace('Licensed under GPL-3.0.', t('Licensed under GPL-3.0.'))}</p>
  </>}>
    <div className="flex flex-col gap-[clamp(1.25rem,4.5dvh,2.5rem)] text-center">
      <LanguagePicker />
      <div className="[@media(max-height:680px)]:hidden"><Mark /></div>
      <div className="flex flex-col gap-3">
        <h1 className="text-balance text-4xl font-semibold tracking-[-0.05em] sm:text-5xl">{t('Set up VAULT')}</h1>
        <p className="mx-auto max-w-sm text-pretty text-base leading-relaxed text-muted-foreground">{t('Your logins, encrypted on this device. No account and no server.')}</p>
      </div>
      <ul className="mx-auto flex w-full max-w-sm flex-col gap-1 text-left text-sm">
        {FACTS.map(([Icon, label]) => <li key={label} className="flex items-center gap-3 rounded-xl px-3 py-2"><span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-foreground"><Icon className="size-4" /></span>{t(label)}</li>)}
      </ul>
    </div>
  </Screen>

  const index = STEPS.indexOf(step)
  const back = () => {
    if (step === 'unlock' && method === 'pin' && pinStage === 'repeat') { setConfirm(''); setError(''); setPinStage('enter'); return }
    go(index === 0 ? 'welcome' : step === 'leaks' && !withPhrase ? 'phrase' : STEPS[index - 1])
  }
  backRef.current = () => { if (!vault.busy) back(); return true }
  const top = <div className="flex shrink-0 items-center justify-between pb-4">
    <Button variant="ghost" size="icon" className="-ml-2 rounded-full" aria-label={t('Back')} onClick={back} disabled={vault.busy}><ArrowLeft /></Button>
    <ol className="flex items-center gap-1.5" aria-label={t('Step {p0} of {p1}', { p0: index + 1, p1: STEPS.length })}>{STEPS.map((item, i) => <li key={item} className={cn('h-1.5 rounded-full bg-secondary transition-[width,background-color] duration-200', i === index ? 'w-6 bg-primary' : 'w-1.5', i < index && 'bg-primary/50')} />)}</ol>
    <span className="size-9" />
  </div>
  const errorBox = error && <Alert className="mt-5"><AlertDescription role="alert">{error}</AlertDescription></Alert>

  if (step === 'look') return <Screen key="look" top={top} footer={<Button size="lg" className="h-12 rounded-full" onClick={() => go(STEPS[1])}>{t('Continue')}<ArrowRight data-icon="inline-end" /></Button>}>
    <Header title={t('Pick a look')} text={t('Tap one to try it on. You can change it any time in Settings.')} />
    <LookPicker vault={vault} />
  </Screen>

  if (step === 'feel') return <Screen key="feel" top={top} footer={<Button size="lg" className="h-12 rounded-full" onClick={() => go('method')}>{t('Continue')}<ArrowRight data-icon="inline-end" /></Button>}>
    <Header title={t('Do you want vibration?')} text={t('Tap one to feel it. You can change it any time in Settings.')} />
    <div role="radiogroup" aria-label={t('Vibration')} className="mt-6 flex flex-col gap-3">
      {HAPTIC_CHOICES.map(([value, title, text]) => <Choice key={value} selected={haptics === value} onSelect={() => { setHaptics(value); setHapticLevel(value); if (value !== 'off') void hapticPreview(value) }} icon={<Vibrate className="size-5" />} title={t(title)} badge={value === 'subtle' ? t('Recommended') : undefined} text={t(text)} />)}
    </div>
    <HapticsOffHint className="mt-4" />
  </Screen>

  if (step === 'method') return <Screen key="method" top={top} footer={<Button size="lg" className="h-12 rounded-full" onClick={() => { setSecret(''); setConfirm(''); setPinStage('enter'); go('unlock') }}>{t('Continue')}<ArrowRight data-icon="inline-end" /></Button>}>
    <Header title={t('How do you want to unlock?')} text={t('You can change this later in Settings.')} />
    <div role="radiogroup" aria-label={t('Unlock method')} className="mt-6 flex flex-col gap-3">
      <Choice selected={method === 'password'} onSelect={() => setMethod('password')} icon={<KeyRound className="size-5" />} title={t('Master password')} badge={t('Recommended')} text={t('12 or more characters. The strongest protection for your vault.')} />
      <Choice selected={method === 'pin'} onSelect={() => setMethod('pin')} icon={<Grid3x3 className="size-5" />} title={t('PIN')} text={t('6 to 12 digits, quick to type on a phone. Best with a recovery phrase, in case you forget it. A short PIN is easier to guess than a long password if someone copies your vault file.')} />
    </div>
  </Screen>

  if (step === 'unlock' && method === 'pin') {
    const repeating = pinStage === 'repeat'
    const finishEnter = () => { const problem = pinProblem(secret); if (problem) { setError(problem); setSecret(''); return } setError(''); setPinStage('repeat') }
    const finishRepeat = (value = confirm) => {
      if (value === secret) { go('phrase'); return }
      setError(t('The two PINs do not match. Try again.')); setConfirm('')
    }
    return <Screen key={`pin-${pinStage}`} top={top}>
      <div className="flex flex-1 flex-col justify-between gap-6 [@media(max-height:680px)]:gap-2">
        <Header title={repeating ? t('Repeat your PIN') : t('Choose a PIN')} text={repeating ? t('Type the same digits again.') : t('Use 6 to 12 digits. Avoid birthdays and patterns like 123456.')} />
        <p role="alert" className="min-h-5 text-center text-sm text-destructive">{error}</p>
        <div className="pb-[max(1rem,var(--safe-bottom))] [@media(max-height:680px)]:pb-[max(.25rem,var(--safe-bottom))]">
          {repeating
            ? <PinPad label={t('Repeat PIN')} value={confirm} error={Boolean(error)} onChange={value => { setError(''); setConfirm(value); if (value.length === secret.length) finishRepeat(value) }} onDone={() => finishRepeat()} minLength={1} />
            : <PinPad label={t('New PIN')} value={secret} error={Boolean(error)} onChange={value => { setError(''); setSecret(value) }} onDone={finishEnter} />}
        </div>
      </div>
    </Screen>
  }

  if (step === 'unlock') return <Screen key="password" top={top} onSubmit={() => {
    setError('')
    const problem = masterPasswordProblem(secret)
    if (problem) { setError(problem); return }
    if (secret !== confirm) { setError(t('The two passwords do not match.')); return }
    go('phrase')
  }} footer={<Button type="submit" size="lg" className="h-12 rounded-full" disabled={!secret || !confirm}>{t('Continue')}<ArrowRight data-icon="inline-end" /></Button>}>
    <Header title={t('Choose a master password')} text={t('A few unrelated words make a strong password that is easy to remember.')} />
    <FieldGroup className="mt-6">
      <Field><FieldLabel htmlFor="master">{t('Master password')}</FieldLabel><PasswordInput id="master" value={secret} onChange={event => setSecret(event.target.value)} required maxLength={1024} autoComplete="new-password" autoFocus /><StrengthMeter password={secret} /></Field>
      <Field><FieldLabel htmlFor="confirm-master">{t('Repeat it')}</FieldLabel><PasswordInput id="confirm-master" value={confirm} onChange={event => setConfirm(event.target.value)} required maxLength={1024} autoComplete="new-password" /></Field>
    </FieldGroup>
    {errorBox}
  </Screen>

  if (step === 'phrase') return <Screen key="phrase" top={top} footer={<>
    <Button size="lg" className="h-12 rounded-full" onClick={() => go('check')}>{t('I wrote it down')}<ArrowRight data-icon="inline-end" /></Button>
    {<Button size="lg" variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-full text-muted-foreground" onClick={() => { setWithPhrase(false); go('leaks') }}>{t('Later. Set it up any time in Settings.')}</Button>}
  </>}>
    <Header title={t('Write down your recovery phrase')} text={method === 'pin' ? t('If you forget your PIN, these 24 words open your vault. Anyone who has them can open it too, so keep them on paper, not in a screenshot or a note app.') : t('If you forget your master password, these 24 words open your vault. Anyone who has them can open it too, so keep them on paper, not in a screenshot or a note app.')} />
    <div className="mt-6"><PhraseGrid phrase={phrase} /></div>
    {errorBox}
  </Screen>

  if (step === 'check') return <Screen key="check" top={top} onSubmit={() => { if (check.correct) { setWithPhrase(true); go('leaks') } }} footer={<>
    <Button type="submit" size="lg" className="h-12 rounded-full" disabled={!check.correct}>{t('Continue')}<ArrowRight data-icon="inline-end" /></Button>
    <button type="button" className="min-h-11 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => go('phrase')}>{t('Show the words again')}</button>
  </>}>
    <Header title={t('Check your copy')} text={t('Type these words from what you wrote down.')} />
    <div className="mt-6"><PhraseCheck check={check} /></div>
  </Screen>

  return <Screen key="leaks" top={top} onSubmit={() => void create()} footer={<Button type="submit" size="lg" className="h-12 rounded-full" disabled={vault.busy}>{vault.busy ? t('Creating vault…') : t('Create vault')}{!vault.busy && <Check data-icon="inline-end" />}</Button>}>
    <Header title={t('Check for leaked passwords?')} text={t('Vault can compare your passwords with Have I Been Pwned, a public list of passwords from data breaches. You can change this later in Settings.')} />
    <div className="mt-6 flex flex-col gap-2" role="radiogroup" aria-label={t('Leak check')}>
      {([[false, t('Keep everything offline'), t('Vault never connects to the internet. The security check still finds weak and reused passwords.')], [true, t('Check when I ask'), t('Only when you tap Check, Vault sends the first 5 characters of a scrambled version (SHA-1 hash) of each password. Never the password itself, never your username.')]] as const).map(([value, title, text]) => <button key={title} type="button" role="radio" aria-checked={leakCheck === value} onClick={() => setLeakCheck(value)} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-left outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary aria-checked:border-primary">
        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border" aria-hidden="true">{leakCheck === value && <span className="size-2.5 rounded-full bg-primary" />}</span>
        <span className="flex flex-col gap-1"><span className="font-medium">{title}</span><span className="text-sm leading-relaxed text-muted-foreground">{text}</span></span>
      </button>)}
    </div>
    {errorBox}
  </Screen>
}

function Header({ title, text }: { title: string; text: string }) {
  return <div className="flex flex-col gap-2"><h1 className="text-balance text-3xl font-semibold tracking-[-0.04em]">{title}</h1><p className="text-pretty leading-relaxed text-muted-foreground">{text}</p></div>
}

function Choice({ selected, onSelect, icon, title, text, badge }: { selected: boolean; onSelect: () => void; icon: ReactNode; title: string; text: string; badge?: string }) {
  return <button type="button" role="radio" aria-checked={selected} onClick={onSelect} className={cn('flex items-start gap-4 rounded-2xl border bg-card p-5 text-left outline-none transition-[border-color,box-shadow] focus-visible:ring-3 focus-visible:ring-ring/40', selected ? 'border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_18%,transparent)]' : 'border-border hover:border-foreground/20')}>
    <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground')}>{icon}</span>
    <span className="flex flex-1 flex-col gap-1"><span className="flex items-center gap-2 font-medium">{title}{badge && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">{badge}</span>}</span><span className="text-sm leading-relaxed text-muted-foreground">{text}</span></span>
    <span className={cn('mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border', selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{selected && <Check className="size-3" strokeWidth={3} />}</span>
  </button>
}

/** Language on the very first screen: the device language is picked already, one tap switches. */
function LanguagePicker() {
  const current = useLanguage()
  return <div role="radiogroup" aria-label="Language / Sprache" className="mx-auto grid w-56 grid-cols-2 gap-1 rounded-full bg-secondary p-1 text-sm">
    {([['en', 'English'], ['de', 'Deutsch']] as const).map(([value, label]) => <button key={value} type="button" role="radio" lang={value} aria-checked={current === value} onClick={() => { void hapticTap(); setLanguage(value) }} className={cn('h-9 rounded-full font-medium outline-none transition-[background-color,color,box-shadow] duration-200 focus-visible:ring-3 focus-visible:ring-ring/40', current === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}>{label}</button>)}
  </div>
}

const LOOK_THEMES = ['mono', 'classic', 'ocean', 'forest', 'rose', 'amber', 'midnight', 'gradient', 'glass', 'paper', 'terminal', 'soft'] as const
const PREVIEW_ROWS = [{ title: 'GitHub', user: 'mklein-dev', url: 'https://github.com' }, { title: 'Spotify', user: 'support@tryvault.download', url: 'https://accounts.spotify.com' }, { title: 'Discord', user: 'mara_plays', url: 'https://discord.com' }]

/** Mode and theme for a new vault. Every tap repaints the whole screen, so the screen is the preview. */
function LookPicker({ vault }: { vault: VaultController }) {
  const theme = vault.setupLook?.theme ?? vault.look.theme
  const appearance = vault.setupLook?.appearance ?? vault.look.appearance ?? 'mono'
  const pick = (patch: Partial<{ theme: typeof theme; appearance: Appearance }>) => { void hapticTap(); vault.previewLook({ theme, appearance, ...patch }) }
  return <div className="mt-6 flex flex-col gap-5">
    <div role="radiogroup" aria-label={t('Mode')} className="grid grid-cols-3 gap-1 rounded-full bg-secondary p-1">
      {([['light', t('Light'), Sun], ['dark', t('Dark'), Moon], ['system', t('Auto'), SunMoon]] as const).map(([value, label, Icon]) => <button key={value} type="button" role="radio" aria-checked={theme === value} onClick={() => pick({ theme: value })} className={cn('flex h-10 items-center justify-center gap-2 rounded-full text-sm font-medium outline-none transition-[background-color,color,box-shadow] duration-200 focus-visible:ring-3 focus-visible:ring-ring/40', theme === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}><Icon className="size-4" />{label}</button>)}
    </div>
    <div className="look-preview" aria-hidden="true">
      <div className="flex items-center gap-2"><span className="h-8 flex-1 rounded-full bg-secondary" /><span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground"><Plus className="size-4" /></span></div>
      <div className="flex flex-col gap-1">{PREVIEW_ROWS.map(row => <div key={row.title} className="flex items-center gap-3 rounded-xl px-1 py-1.5"><BrandTile entry={{ title: row.title, url: row.url, icon: undefined, category: 'Other' }} size="sm" /><span className="flex min-w-0 flex-col"><span className="text-sm font-medium">{row.title}</span><span className="truncate text-xs text-muted-foreground">{row.user}</span></span></div>)}</div>
      <div className="look-preview-nav"><span data-active /><span /><span /><span /></div>
    </div>
    <div role="radiogroup" aria-label={t('Theme')} className="grid grid-cols-3 gap-2">
      {LOOK_THEMES.map(value => <button key={value} type="button" role="radio" aria-checked={appearance === value} onClick={() => pick({ appearance: value })} className={cn('flex flex-col items-center gap-2 rounded-2xl border bg-card p-2 pb-2.5 text-xs font-medium outline-none transition-[border-color,box-shadow] duration-200 focus-visible:ring-3 focus-visible:ring-ring/40', appearance === value ? 'border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_20%,transparent)]' : 'border-border')}>
        <span className="look-chip" data-preview={value} data-mode={theme === 'dark' ? 'dark' : 'light'}><span /><span /></span>{t(APPEARANCE_INFO[value].title)}
      </button>)}
    </div>
  </div>
}

// ---- Unlock ------------------------------------------------------------------------------

function Unlock({ vault, onImport }: { vault: VaultController; onImport: () => void }) {
  const [secret, setSecret] = useState('')
  const [error, setError] = useState('')
  const [recovering, setRecovering] = useState(false)
  const pin = vault.unlockMethod === 'pin'
  const { data: biometric, mutate: refreshBiometric } = useSWR(BIOMETRIC_KEY, biometricStatus, { revalidateOnFocus: false, revalidateOnReconnect: false })
  const fingerprint = biometric?.enabled
  async function unlockWithFingerprint() {
    setError('')
    try { await vault.unlockBiometric() }
    catch (cause) { if (!biometricCancelled(cause)) { setError(messageOf(cause)); void refreshBiometric() } }
  }
  // Offer the fingerprint prompt once per lock screen: on app start, or when the user comes back.
  // Not right after pressing "Lock vault", which would undo the lock they just asked for.
  const prompted = useRef(false)
  useEffect(() => {
    if (!fingerprint || prompted.current) return
    const ask = () => { if (document.hidden || prompted.current) return; prompted.current = true; void unlockWithFingerprint() }
    if (vault.lockVersion === 0) ask()
    document.addEventListener('visibilitychange', ask)
    return () => document.removeEventListener('visibilitychange', ask)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fingerprint])
  async function submit() {
    setError('')
    try { await vault.unlock(secret); setSecret('') }
    catch (cause) { setError(messageOf(cause)); setSecret('') }
  }
  const links = <div className="flex flex-col items-center gap-1 text-sm">
    {vault.recoveryEnabled && <button type="button" className="min-h-10 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setRecovering(true)}>{pin ? t('Forgot your PIN?') : t('Forgot your password?')}</button>}
    <button type="button" className="min-h-10 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={onImport}>{t('Restore a backup instead')}</button>
  </div>
  const fingerprintButton = fingerprint && <Button type="button" variant="outline" size="lg" className="h-12 w-full rounded-full" disabled={vault.busy} onClick={() => void unlockWithFingerprint()}><Fingerprint data-icon="inline-start" />{t('Use fingerprint')}</Button>
  const title = <div className="flex flex-col gap-2 text-center"><h1 className="text-3xl font-semibold tracking-[-0.05em] sm:text-4xl [@media(max-height:680px)]:text-2xl">{t('Unlock VAULT')}</h1><p className="text-muted-foreground">{vault.busy ? t('Unlocking…') : pin ? t('Enter your PIN') : t('Enter your master password')}</p></div>
  return <>
    {pin
      ? <Screen center>
          <div className="flex min-h-full flex-1 flex-col justify-between gap-3 pt-2">
            <div className="flex flex-col gap-5"><div className="[@media(max-height:820px)]:hidden"><Mark small><LockKeyhole className="size-7" strokeWidth={1.6} /></Mark></div>{title}</div>
            <p role="alert" className="min-h-5 text-center text-sm text-destructive">{error}</p>
            <PinPad label={t('PIN')} value={secret} error={Boolean(error)} disabled={vault.busy} doneLabel={t('Unlock')} onChange={value => { setError(''); setSecret(value) }} onDone={() => void submit()} />
            <div className="pin-links flex flex-col gap-1 pb-[max(.75rem,var(--safe-bottom))]">{fingerprintButton}{links}</div>
          </div>
        </Screen>
      : <Screen center onSubmit={() => void submit()} footer={<>
          <Button type="submit" size="lg" className="h-12 w-full rounded-full text-base" disabled={vault.busy || !secret}>{vault.busy ? t('Unlocking…') : t('Unlock')}</Button>
          {fingerprintButton}
          {links}
        </>}>
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-5"><Mark><LockKeyhole className="size-9" strokeWidth={1.6} /></Mark>{title}</div>
            <Field><FieldLabel htmlFor="master" className="sr-only">{t('Master password')}</FieldLabel><PasswordInput id="master" value={secret} placeholder={t('Master password')} onChange={event => setSecret(event.target.value)} required maxLength={1024} autoComplete="current-password" autoFocus={!fingerprint} /></Field>
            {error && <Alert><AlertDescription role="alert">{error}</AlertDescription></Alert>}
          </div>
        </Screen>}
    {recovering && <RecoverDialog vault={vault} onClose={() => setRecovering(false)} />}
  </>
}

export function RecoverDialog({ vault, onClose, backupText }: { vault: VaultController; onClose: () => void; backupText?: string }) {
  const [phrase, setPhrase] = useState('')
  const [method, setMethod] = useState<UnlockMethod>(vault.unlockMethod)
  const [secret, setSecret] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  return <Dialog open onOpenChange={open => { if (!open && !vault.busy) onClose() }}><DialogContent>
    <DialogHeader><DialogTitle>{t('Open with your recovery phrase')}</DialogTitle><DialogDescription>{method === 'pin' ? t('Enter the 24 words, then choose a new PIN.') : t('Enter the 24 words, then choose a new master password.')}{' '}{t('Backups you exported earlier still open with the old one.')}</DialogDescription></DialogHeader>
    <form className="flex flex-col gap-5" onSubmit={async event => {
      event.preventDefault(); setError('')
      try {
        if (secret !== confirm) throw new Error(method === 'pin' ? t('The two PINs do not match.') : t('The two passwords do not match.'))
        await vault.recover(phrase, secret, method, backupText)
        onClose()
      } catch (cause) { setSecret(''); setConfirm(''); setError(messageOf(cause)) }
    }}>
      <Field><FieldLabel htmlFor="recover-phrase">{t('Recovery phrase')}</FieldLabel><Textarea id="recover-phrase" value={phrase} onChange={event => setPhrase(event.target.value)} rows={4} required maxLength={512} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="font-mono" placeholder={t('24 words, separated by spaces')} /></Field>
      <MethodSwitch value={method} onChange={value => { setMethod(value); setSecret(''); setConfirm('') }} />
      {method === 'pin'
        ? <div className="flex flex-col gap-3"><PinInput aria-label={t('New PIN')} value={secret} onChange={setSecret} placeholder={t('New PIN')} /><PinInput aria-label={t('Repeat new PIN')} value={confirm} onChange={setConfirm} placeholder={t('Repeat')} /></div>
        : <FieldGroup><Field><FieldLabel htmlFor="recover-password">{t('New master password')}</FieldLabel><PasswordInput id="recover-password" value={secret} onChange={event => setSecret(event.target.value)} required maxLength={1024} autoComplete="new-password" /><StrengthMeter password={secret} /></Field><Field><FieldLabel htmlFor="recover-confirm">{t('Repeat it')}</FieldLabel><PasswordInput id="recover-confirm" value={confirm} onChange={event => setConfirm(event.target.value)} required maxLength={1024} autoComplete="new-password" /></Field></FieldGroup>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={vault.busy || !phrase || !secret}>{vault.busy ? t('Opening…') : t('Open vault')}</Button>
    </form>
  </DialogContent></Dialog>
}

export function MethodSwitch({ value, onChange }: { value: UnlockMethod; onChange: (value: UnlockMethod) => void }) {
  return <div role="radiogroup" aria-label={t('Unlock with')} className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1 text-sm font-medium">
    {(['password', 'pin'] as const).map(option => <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)} className={cn('h-9 rounded-lg transition-colors', value === option ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{option === 'pin' ? t('PIN') : t('Password')}</button>)}
  </div>
}
