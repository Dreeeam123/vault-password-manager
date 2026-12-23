'use client'
import { t } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState } from 'react'
import { animate } from 'framer-motion'
import { ChevronRight, Clock3, Copy, Globe, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { checkLeaks } from '@/lib/pwned'
import { messageOf , reuseKey } from '@/lib/types'
import { getHealth } from '@/lib/health'
import type { Entry } from '@/lib/types'
import { cn } from '@/lib/utils'
import { BrandTile } from './brand-tile'

type Issue = 'leaked' | 'reused' | 'weak' | 'old'
const LEAKED = { key: 'leaked' as const, label: 'Leaked', text: 'Found in a data breach. Change it first.', icon: Globe }
const ISSUES: { key: Exclude<Issue, 'leaked'>; label: string; text: string; icon: typeof Copy }[] = [
  { key: 'reused', label: 'Reused', text: 'One leak opens several accounts.', icon: Copy },
  { key: 'weak', label: 'Weak', text: 'Short or easy to guess.', icon: ShieldAlert },
  { key: 'old', label: 'Older', text: 'Unchanged for 6 months. Fine if strong.', icon: Clock3 },
]

export function HealthView({ entries, onEdit, leakCheck, onLeakCheck, accepted = [], onIgnoreReuse }: { entries: Entry[]; onEdit: (entry: Entry) => void; leakCheck: boolean; onLeakCheck: (on: boolean) => void; accepted?: string[]; onIgnoreReuse?: (keys: string[]) => void }) {
  const health = useMemo(() => getHealth(entries, Date.now(), accepted), [entries, accepted])
  // "Ignore" on a reused password accepts every login that shares it (e.g. one password for several Google accounts).
  const ignoreGroup = (entry: Entry) => onIgnoreReuse?.(health.reused.filter(other => other.password === entry.password).map(reuseKey))
  const [filter, setFilter] = useState<Issue | 'all'>('all')
  // Results live only while this screen is open; they are never saved.
  const [leaks, setLeaks] = useState<{ ids: Map<string, number>; checked: number } | null>(null)
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [leakError, setLeakError] = useState('')
  const leaked = useMemo(() => leaks ? entries.filter(entry => leaks.ids.has(entry.id)) : [], [entries, leaks])
  const lists: Record<Issue, Entry[]> = { ...health, leaked }
  // Leaked first, then reused: one leak there costs the most. Each login appears once, with its worst issue.
  const fixFirst = useMemo(() => {
    const seen = new Set<string>()
    const rows: { entry: Entry; issue: Issue }[] = []
    for (const key of ['leaked', 'reused', 'weak', 'old'] as const) for (const entry of lists[key]) if (!seen.has(entry.id)) { seen.add(entry.id); rows.push({ entry, issue: key }) }
    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health, leaked])
  const rows = filter === 'all' ? fixFirst : lists[filter].map(entry => ({ entry, issue: filter }))
  async function runLeakCheck() {
    setLeakError(''); setProgress([0, 0])
    try { const ids = await checkLeaks(entries, fetch, (done, total) => setProgress([done, total])); setLeaks({ ids, checked: entries.length }); if (ids.size) setFilter('all') }
    catch (error) { setLeakError(messageOf(error)) } finally { setProgress(null) }
  }
  const labelOf = (issue: Issue) => t(issue === 'leaked' ? LEAKED.label : ISSUES.find(item => item.key === issue)!.label)
  const r = 52, c = 2 * Math.PI * r
  const score = useCountUp(health.total ? health.score : 0)
  const color = health.score >= 80 ? '#3fb26b' : 'var(--warning)'

  return <div className="flex flex-col gap-6">
    <header><h1 className="page-heading">{t('Security')}</h1><p className="mt-1 text-sm text-muted-foreground">{leakCheck ? t('Checked on this device. The leak check sends only 5 characters of a hash, when you tap it.') : t('Checked on this device. Nothing is sent anywhere.')}</p></header>

    <section className="flex flex-col items-center gap-6 rounded-[24px] border border-border bg-card p-6 sm:flex-row sm:p-8">
      <div className="relative flex size-[128px] shrink-0 items-center justify-center">
        <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden="true"><circle cx="60" cy="60" r={r} fill="none" stroke="var(--secondary)" strokeWidth="9" /><circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} /></svg>
        <span className="flex flex-col items-center"><span className="text-4xl font-semibold tabular-nums tracking-tight">{health.total ? Math.round(score) : '–'}</span><span className="text-xs text-muted-foreground">{t('of 100')}</span></span>
      </div>
      <div className="text-center sm:text-left">
        <h2 className="text-xl font-semibold tracking-tight">{!health.total ? t('Nothing to check yet') : health.affected.size === 0 ? t('Every password looks good') : health.affected.size === 1 ? t('1 login to fix') : t('{p0} logins to fix', { p0: health.affected.size })}</h2>
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">{!health.total ? t('Save a login and Vault checks it right away.') : t('{p0} of {p1} passwords have no issues. Start at the top of the list: reused passwords matter most.', { p0: health.total - health.affected.size, p1: health.total })}</p>
      </div>
    </section>

    {entries.length > 0 && <section aria-label={t('Leak check')} className="form-card">
      <div className="form-row flex flex-wrap items-center gap-3 px-5 py-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-secondary"><Globe className="size-4" /></span>
        <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-auto">
          <p className="text-sm font-medium">{!leakCheck ? t('Leak check is off') : progress ? t('Checking {p0} of {p1}', { p0: progress[0], p1: progress[1] || '…' }) : leaks ? leaked.length ? leaked.length === 1 ? t('1 password was found in data breaches') : t('{n} passwords were found in data breaches', { n: leaked.length }) : t('None of your {p0} passwords were found in data breaches', { p0: leaks.checked }) : t('Check for leaked passwords')}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">{leakError || (!leakCheck ? t('Turn it on to compare your passwords with Have I Been Pwned. Only 5 characters of a hash are sent.') : t('Compares with Have I Been Pwned. Only 5 characters of each password’s hash are sent, never the password.'))}</p>
        </div>
        {leakCheck
          ? <Button variant="outline" className="w-full rounded-full sm:w-auto" disabled={Boolean(progress)} onClick={() => void runLeakCheck()}>{progress ? <Loader2 className="animate-spin" data-icon="inline-start" /> : null}{leaks ? t('Check again') : t('Check now')}</Button>
          : <Button variant="outline" className="w-full rounded-full sm:w-auto" onClick={() => onLeakCheck(true)}>{t('Turn on')}</Button>}
      </div>
    </section>}

    <div className="grid grid-cols-3 gap-2">{ISSUES.map(issue => <button key={issue.key} type="button" aria-pressed={filter === issue.key} onClick={() => setFilter(filter === issue.key ? 'all' : issue.key)} className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 text-left outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary aria-pressed:border-primary">
      <issue.icon className="size-4 text-muted-foreground" />
      <span className="mt-2 text-2xl font-semibold tabular-nums">{health[issue.key].length}</span>
      <span className="text-sm font-medium">{t(issue.label)}</span>
      <span className="hidden text-xs leading-relaxed text-muted-foreground sm:block">{t(issue.text)}</span>
    </button>)}</div>

    <section aria-labelledby="fix-heading" className="flex flex-col gap-2">
      <h2 id="fix-heading" className="px-1 text-sm font-medium">{filter === 'all' ? t('Fix first') : `${labelOf(filter)} passwords`}</h2>
      {rows.length
        ? <ul className="form-card">{rows.map(({ entry, issue }) => <li key={entry.id} className="form-row">
            <button type="button" onClick={() => onEdit(entry)} className="flex w-full items-center gap-3.5 px-4 py-3 text-left outline-none hover:bg-secondary/60 focus-visible:bg-secondary">
              <BrandTile entry={entry} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{entry.title}</span><span className="block truncate text-sm text-muted-foreground">{entry.username}</span></span>
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', issue === 'old' ? 'bg-secondary text-muted-foreground' : issue === 'leaked' ? 'bg-destructive/15 text-destructive' : 'bg-[color-mix(in_srgb,var(--warning)_16%,transparent)] text-[var(--warning)]')}>{labelOf(issue)}</span>
              <span className="hidden text-sm text-primary sm:inline">{t('Change')}</span><ChevronRight className="size-4 text-muted-foreground" />
            </button>
            {issue === 'reused' && onIgnoreReuse && <div className="-mt-1 flex justify-end px-4 pb-2"><button type="button" className="min-h-8 rounded-full px-3 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={() => ignoreGroup(entry)}>{t('Ignore: I share this password on purpose')}</button></div>}
          </li>)}</ul>
        : <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-6 py-10 text-center"><ShieldCheck className="size-7 text-primary" strokeWidth={1.5} /><p className="font-medium">{t('Nothing to fix here')}</p><p className="text-sm text-muted-foreground">{health.total ? t('Vault keeps checking as you add and change logins.') : t('Your check starts with your first login.')}</p></div>}
    </section>
    <p className="text-xs leading-relaxed text-muted-foreground">{leakCheck ? <>{t('Strength, reuse and age are checked on this device.')}{' '}<button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => onLeakCheck(false)}>{t('Turn the leak check off')}</button></> : t('A local check of strength, reuse and age. Turn on the leak check to also find passwords from data breaches.')}</p>
  </div>
}

/** Tweens a number towards its new value, so the score counts up instead of jumping. */
function useCountUp(target: number) {
  const [value, setValue] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = target; setValue(target); return }
    const controls = animate(from.current, target, { duration: .7, ease: [.2, 0, 0, 1], onUpdate: latest => { from.current = latest; setValue(latest) } })
    return () => controls.stop()
  }, [target])
  return value
}
