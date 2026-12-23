'use client'
import { t } from '@/lib/i18n'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowLeft, LogIn, ArrowUpRight, Clock3, Copy, Eye, EyeOff, Globe, KeyRound, NotebookText, Pencil, Star, Tag, UserRound, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { copySecret } from '@/lib/clipboard'
import { hapticToggle } from '@/lib/native'
import { loginDomain } from '@/lib/vault-list'
import { SIGN_IN_PROVIDERS, type Entry } from '@/lib/types'
import { cn } from '@/lib/utils'
import { BrandTile, useEntryBrand } from './brand-tile'
import { CopyButton } from './copy-button'
import { TagChip } from './tag-input'
import { CountdownRing, NextCode, useTotp } from './totp'

export type EntryIssues = { weak: boolean; reused: Entry[]; old: boolean }
const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function Field({ icon: Icon, label, children, actions }: { icon: LucideIcon; label: string; children: ReactNode; actions?: ReactNode }) {
  return <div className="field-card flex min-h-[68px] items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-3">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-secondary text-muted-foreground" aria-hidden="true"><Icon className="size-[17px]" strokeWidth={1.8} /></span>
    <div className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="text-xs text-muted-foreground">{t(label)}</span><div className="min-w-0 break-words text-[15px]">{children}</div></div>
    {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
  </div>
}

function CodeField({ setupKey, timeout }: { setupKey: string; timeout: number }) {
  const totp = useTotp(setupKey)
  return <Field icon={Clock3} label={t('2FA code')} actions={totp && <><CountdownRing left={totp.left} period={totp.period} size={38} /><CopyButton compact value={totp.code} label={t('2FA code')} timeout={timeout} /></>}>
    {totp ? <span className="flex flex-col"><span className="whitespace-nowrap font-mono text-[24px] font-medium leading-tight tracking-[.1em] sm:text-[28px] sm:tracking-[.14em]">{totp.grouped.replace(' ', ' · ')}</span><NextCode className="text-muted-foreground" code={totp.next} /></span> : <span className="text-muted-foreground">{t('The setup key is not valid. Edit the login to fix it.')}</span>}
  </Field>
}

/** A calm, read-only view of one login. Editing is one tap away but never the default. */
export function EntryDetail({ entry, issues, timeout, onEdit, onToggleFavorite, onBack, busy, linked }: { linked?: Entry; entry: Entry; issues: EntryIssues; timeout: number; onEdit: () => void; onToggleFavorite: () => void; onBack?: () => void; busy: boolean }) {
  const [revealed, setRevealed] = useState(false)
  const brand = useEntryBrand(entry)
  const domain = loginDomain(entry.url)
  const warning = issues.reused.length ? t('Same password as {p0}{p1}. If one leaks, the others are open too.', { p0: issues.reused.slice(0, 2).map(other => other.title).join(' and '), p1: issues.reused.length > 2 ? ` and ${issues.reused.length - 2} more` : '' })
    : issues.weak ? t('This password is easy to guess.')
    : issues.old ? t('This password has not changed in over six months.') : null
  const history = entry.passwordHistory?.length ?? 0
  return <article key={entry.id} className="relative flex flex-col" style={brand ? { '--brand': `#${brand.hex}` } as CSSProperties : undefined} aria-label={entry.title}>
    <div aria-hidden="true" className="brand-wash pointer-events-none absolute inset-x-0 top-0 h-96" />
    <div className="relative flex flex-col gap-6 p-5 sm:p-7">
      <div className="flex items-center gap-1">
        {onBack && <Button variant="ghost" size="icon" className="rounded-full" aria-label={t('Back to all logins')} onClick={onBack}><ArrowLeft /></Button>}
        <span className="flex-1" />
        <Button variant="ghost" size="icon" className="rounded-full" aria-pressed={entry.favorite} aria-label={entry.favorite ? t('Remove from favorites') : t('Add to favorites')} disabled={busy} onClick={() => { void hapticToggle(); onToggleFavorite() }}><Star className={cn(entry.favorite && 'fill-current')} /></Button>
        <Button variant="outline" className="rounded-full" onClick={onEdit}><Pencil data-icon="inline-start" />{t('Edit')}</Button>
      </div>

      <header className="flex items-center gap-4 sm:gap-5">
        <span data-morph="icon" className="flex shrink-0"><BrandTile entry={entry} size="xl" glow /></span>
        <div className="min-w-0"><h2 className="truncate text-3xl font-semibold tracking-[-0.035em]"><span data-morph="title" className="inline-block max-w-full truncate align-top">{entry.title}</span></h2><p className="truncate text-muted-foreground">{domain || entry.category}</p></div>
      </header>

      {!onBack && <div className="flex flex-wrap gap-2">
        {!entry.signIn && <Button className="h-11 rounded-full px-5" disabled={!entry.password} onClick={() => void copySecret(entry.password, timeout)}><Copy data-icon="inline-start" />{t('Copy password')}</Button>}
        <Button variant="outline" className="h-11 rounded-full px-5" disabled={!entry.username} onClick={() => void copySecret(entry.username, timeout)}>{t('Copy username')}</Button>
        {entry.url && <a className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-5 text-sm font-medium shadow-sm transition-colors hover:bg-secondary" href={entry.url} target="_blank" rel="noopener noreferrer">{t('Open')}{' '}{domain || 'site'}<ArrowUpRight className="size-4" /></a>}
      </div>}

      {warning && <div role="note" className="flex flex-wrap items-center gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] px-4 py-3">
        <span className="size-2 shrink-0 rounded-full bg-[var(--warning)]" />
        <p className="min-w-0 flex-1 text-sm leading-relaxed">{warning}</p>
        <Button size="sm" className="rounded-full bg-[var(--warning)] text-[var(--warning-foreground)] hover:bg-[var(--warning)]" onClick={onEdit}>{t('Change it')}</Button>
      </div>}

      <div className="morph-fields flex flex-col gap-2.5">
        {entry.totp && onBack && <CodeField setupKey={entry.totp} timeout={timeout} />}
        {(entry.username || !entry.signIn) && <Field icon={UserRound} label={t('Username')} actions={<CopyButton compact value={entry.username} label={t('username')} timeout={timeout} />}>{entry.username || <span className="text-muted-foreground">{t('None')}</span>}</Field>}
        {entry.signIn && <Field icon={LogIn} label={t('Sign in with {p0}', { p0: SIGN_IN_PROVIDERS.find(([value]) => value === entry.signIn!.provider)?.[1] ?? 'another account' })} actions={linked?.username ? <CopyButton compact value={linked.username} label={t('account')} timeout={timeout} /> : undefined}>{linked ? <span>{linked.title}{linked.username && <span className="block text-sm text-muted-foreground">{linked.username}</span>}</span> : <span className="text-muted-foreground">{t('No account linked')}</span>}</Field>}
        {!entry.signIn && <Field icon={KeyRound} label={t('Password')} actions={<>
          <Button variant="ghost" size="icon-sm" disabled={!entry.password} aria-label={revealed ? t('Hide password') : t('Show password')} onClick={() => setRevealed(!revealed)}>{revealed ? <EyeOff /> : <Eye />}</Button>
          <CopyButton compact password value={entry.password} label={t('password')} timeout={timeout} />
        </>}>{entry.password ? <span className={cn('font-mono', !revealed && 'block truncate tracking-[.2em]')}>{revealed ? entry.password : '•'.repeat(Math.min(16, Math.max(8, entry.password.length)))}</span> : <span className="text-muted-foreground">{t('None')}</span>}</Field>}
        {entry.totp && !onBack && <CodeField setupKey={entry.totp} timeout={timeout} />}
        {entry.url && <Field icon={Globe} label={t('Website')}><a href={entry.url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{entry.url.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</a></Field>}
        {entry.notes && <Field icon={NotebookText} label={t('Note')}><p className="whitespace-pre-wrap leading-relaxed text-foreground/85">{entry.notes}</p></Field>}
        {entry.tags.length > 0 && <Field icon={Tag} label={t('Tags')}><span className="flex flex-wrap gap-1.5 pt-0.5">{entry.tags.map(tag => <TagChip key={tag}>{tag}</TagChip>)}</span></Field>}
      </div>

      {onBack && !entry.signIn && <Button className="h-12 rounded-full text-base" disabled={!entry.password} onClick={() => void copySecret(entry.password, timeout)}><Copy data-icon="inline-start" />{t('Copy password')}</Button>}

      <p className="flex flex-wrap gap-x-5 gap-y-1 px-1 text-sm text-muted-foreground">
        {!entry.signIn && <span>{t('Password changed')}{' '}{date(entry.passwordChangedAt)}</span>}
        <span>{t(entry.category)}</span>
        {history > 0 && <button className="underline underline-offset-4 hover:text-foreground" onClick={onEdit}>{history === 1 ? t('1 earlier password') : t('{history} earlier passwords', { history })}</button>}
      </p>
    </div>
  </article>
}
