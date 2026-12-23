'use client'
import { t } from '@/lib/i18n'

import { useMemo, useState, type CSSProperties } from 'react'
import { Check, Copy, KeyRound, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { copySecret } from '@/lib/clipboard'
import { brandInk } from '@/lib/brands'
import { loginDomain } from '@/lib/vault-list'
import { CODE_LAYOUTS, messageOf, type CodeLayout, type Entry, type Settings } from '@/lib/types'
import type { VaultController } from '@/hooks/use-vault'
import { useMediaQuery } from '@/hooks/use-brands'
import { cn } from '@/lib/utils'
import { BrandTile, useEntryBrand } from './brand-tile'
import { CountdownRing, NextCode, useTotp, WaveCountdown } from './totp'

type CodeLook = Settings['codes']
const LAYOUT_LABEL: Record<CodeLayout, string> = { list: 'List', cards: 'Cards', wallet: 'Wallet' }

export function CodesView({ vault, onOpenVault }: { vault: VaultController; onOpenVault: () => void }) {
  const settings = vault.data!.settings
  const look = settings.codes
  const timeout = settings.clipboardTimeout
  const wide = useMediaQuery('(min-width: 1024px)')
  const [customizing, setCustomizing] = useState(false)
  const entries = useMemo(() => vault.data!.entries.filter(entry => entry.totp).sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title)), [vault.data])
  const [front, setFront] = useState<string | null>(null)
  async function change(patch: Partial<CodeLook>) {
    try { await vault.setSettings({ ...settings, codes: { ...look, ...patch } }) } catch (error) { toast.error(messageOf(error)) }
  }
  const panel = <Customize look={look} busy={vault.busy} onChange={patch => void change(patch)} />

  return <div className="flex flex-col gap-3 lg:h-full lg:flex-row">
    <section aria-labelledby="codes-heading" className="pane flex min-w-0 flex-1 flex-col gap-5 pb-8 lg:overflow-y-auto lg:p-8">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1"><h1 id="codes-heading" className="page-heading">{t('2FA codes')}</h1><p className="mt-1 text-sm text-muted-foreground">{entries.length === 0 ? t('Codes for two-factor sign-in, next to your passwords.') : entries.length === 1 ? t('1 account · tap to copy') : t('{n} accounts · tap to copy', { n: entries.length })}</p></div>
        {entries.length > 0 && <Button variant="outline" className="rounded-full" aria-pressed={customizing} onClick={() => setCustomizing(!customizing)}><SlidersHorizontal data-icon="inline-start" />{t('Customize')}</Button>}
      </header>

      {entries.length === 0
        ? <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-border px-6 py-14 text-center">
            <span className="icon-tile size-14 rounded-2xl"><KeyRound className="size-6 text-primary" /></span>
            <div className="flex max-w-sm flex-col gap-2"><h2 className="text-xl font-semibold tracking-tight">{t('No 2FA codes yet')}</h2><p className="text-pretty text-sm leading-relaxed text-muted-foreground">{t('When a website turns on two-factor sign-in, it shows a setup key next to the QR code. Open that login, choose Edit and paste the key under “2FA setup key”.')}</p></div>
            <Button className="rounded-full" onClick={onOpenVault}>{t('Go to logins')}</Button>
          </div>
        : look.layout === 'list'
          ? <ul className="panel flex flex-col overflow-hidden">{entries.map(entry => <CodeRow key={entry.id} entry={entry} hidden={look.hidden} timeout={timeout} />)}</ul>
          : look.layout === 'cards'
            ? <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{entries.map(entry => <li key={entry.id}><CodeCard entry={entry} look={look} timeout={timeout} /></li>)}</ul>
            : <Wallet entries={entries} look={look} timeout={timeout} front={front} onFront={setFront} />}
    </section>

    {customizing && wide && <aside aria-label={t('Customize codes')} className="pane flex w-[300px] shrink-0 flex-col gap-5 self-start p-5">
      <div className="flex items-center"><h2 className="flex-1 font-semibold">{t('Customize')}</h2><Button variant="ghost" size="icon-sm" aria-label={t('Close')} onClick={() => setCustomizing(false)}><X /></Button></div>
      {panel}
    </aside>}
    {customizing && !wide && <Dialog open onOpenChange={setCustomizing}><DialogContent><DialogHeader><DialogTitle>{t('Customize codes')}</DialogTitle><DialogDescription>{t('Only changes how codes look on this vault.')}</DialogDescription></DialogHeader>{panel}</DialogContent></Dialog>}
  </div>
}

function Customize({ look, busy, onChange }: { look: CodeLook; busy: boolean; onChange: (patch: Partial<CodeLook>) => void }) {
  return <div className="flex flex-col gap-5">
    <fieldset className="flex flex-col gap-2"><legend className="mb-2 text-sm text-muted-foreground">{t('Show codes as')}</legend>
      <div className="grid grid-cols-3 gap-2">{CODE_LAYOUTS.map(layout => <button key={layout} type="button" disabled={busy} aria-pressed={look.layout === layout} onClick={() => onChange({ layout })} className="group flex flex-col items-center gap-1.5 rounded-xl text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary aria-pressed:text-foreground">
        <span className="layout-preview" data-layout={layout} aria-hidden="true"><span /><span /><span /><span /></span>{t(LAYOUT_LABEL[layout])}
      </button>)}</div>
    </fieldset>
    <fieldset><legend className="mb-2 text-sm text-muted-foreground">{t('Card color')}</legend>
      <div className="segmented" role="group">{(['brand', 'graphite'] as const).map(color => <button key={color} type="button" disabled={busy || look.layout === 'list'} aria-pressed={look.color === color} onClick={() => onChange({ color })}>{color === 'brand' ? t('Brand colors') : t('Graphite')}</button>)}</div>
    </fieldset>
    <label className="flex items-center gap-3 text-sm"><span className="flex-1">{t('Hide codes until I tap')}</span><Switch checked={look.hidden} disabled={busy} onCheckedChange={hidden => onChange({ hidden })} /></label>
    <p className="text-xs leading-relaxed text-muted-foreground">{t('Accent color and light or dark mode are in Settings → Appearance.')}</p>
  </div>
}

/** Copies the code; with hidden codes the first tap only reveals it. */
function useCodeAction(code: string | undefined, hidden: boolean, timeout: number) {
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState(false)
  const masked = hidden && !shown
  async function act() {
    if (!code) return
    if (masked) { setShown(true); setTimeout(() => setShown(false), 20000); return }
    if (await copySecret(code, timeout)) { setCopied(true); setTimeout(() => setCopied(false), 1500) }
  }
  return { masked, copied, act }
}

function brandStyle(hex: string | undefined, color: CodeLook['color']): CSSProperties {
  if (!hex || color === 'graphite') return {}
  return { '--card-bg': `#${hex}`, '--card-ink': brandInk(hex) } as CSSProperties
}

function CodeCard({ entry, look, timeout, compact = false, onSelect }: { entry: Entry; look: CodeLook; timeout: number; compact?: boolean; onSelect?: () => void }) {
  const totp = useTotp(entry.totp)
  const brand = useEntryBrand(entry)
  const { masked, copied, act } = useCodeAction(totp?.code, look.hidden, timeout)
  const label = onSelect ? t('Bring {p0} to the front', { p0: entry.title }) : masked ? t('Show code for {p0}', { p0: entry.title }) : t('Copy code for {p0}', { p0: entry.title })
  return <button type="button" onClick={onSelect ?? (() => void act())} aria-label={label} data-brand={Boolean(brand && look.color === 'brand') || undefined} style={brandStyle(brand?.hex, look.color)} className={cn('code-card flex w-full flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background', compact ? 'h-[60px] justify-start' : 'h-44')}>
    <span className="flex w-full items-center gap-3">
      <BrandTile entry={entry} size="sm" className="code-card-tile" />
      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate font-semibold">{entry.title}</span>{!compact && <span className="code-card-sub truncate text-xs">{entry.username || loginDomain(entry.url)}</span>}</span>
      {compact ? <span className="font-mono text-[15px] tracking-[.08em]">{masked ? '••• •••' : totp?.grouped ?? '––– –––'}</span>
        : <span className="code-card-chip flex size-9 items-center justify-center rounded-xl" aria-hidden="true">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}</span>}
    </span>
    {!compact && <>
      <span className="mt-auto flex w-full items-end justify-between gap-3"><span className="font-mono text-[32px] font-medium leading-none tracking-[.12em]">{masked ? '••• •••' : totp?.grouped ?? '––– –––'}</span><span className="code-card-sub flex flex-col items-end gap-1 text-xs tabular-nums">{totp && !masked && <NextCode code={totp.next} />}{totp && <span>{totp.left} s</span>}</span></span>
      {totp ? <WaveCountdown className="mt-2.5 w-full" left={totp.left} period={totp.period} /> : <span className="mt-2.5 block h-[14px]" />}
    </>}
  </button>
}

function Wallet({ entries, look, timeout, front, onFront }: { entries: Entry[]; look: CodeLook; timeout: number; front: string | null; onFront: (id: string) => void }) {
  const first = entries.find(entry => entry.id === front) ?? entries[0]
  const rest = entries.filter(entry => entry.id !== first.id)
  return <div className="mx-auto flex w-full max-w-md flex-col">
    <CodeCard entry={first} look={look} timeout={timeout} />
    <ul className="mt-3 flex flex-col" aria-label={t('More codes')}>
      {rest.map((entry, index) => <li key={entry.id} className="wallet-slot" style={{ zIndex: index + 1 }}>
        <CodeCard entry={entry} look={look} timeout={timeout} compact onSelect={() => onFront(entry.id)} />
      </li>)}
    </ul>
  </div>
}

function CodeRow({ entry, hidden, timeout }: { entry: Entry; hidden: boolean; timeout: number }) {
  const totp = useTotp(entry.totp)
  const { masked, copied, act } = useCodeAction(totp?.code, hidden, timeout)
  return <li className="border-b border-border last:border-0">
    <button type="button" onClick={() => void act()} aria-label={masked ? t('Show code for {p0}', { p0: entry.title }) : t('Copy code for {p0}', { p0: entry.title })} className="flex w-full items-center gap-3.5 px-4 py-3 text-left outline-none transition-colors hover:bg-secondary/60 focus-visible:bg-secondary">
      <BrandTile entry={entry} />
      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate font-medium">{entry.title}</span><span className="truncate text-sm text-muted-foreground">{entry.username || loginDomain(entry.url)}</span></span>
      <span className="flex shrink-0 flex-col items-end"><span className="font-mono text-xl tracking-[.1em]">{masked ? '••• •••' : totp?.grouped ?? '––– –––'}</span>{totp && !masked && <NextCode className="text-muted-foreground" code={totp.next} />}</span>
      {totp && <CountdownRing left={totp.left} period={totp.period} size={30} />}
      <span className="flex size-8 items-center justify-center text-muted-foreground" aria-hidden="true">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}</span>
    </button>
  </li>
}
