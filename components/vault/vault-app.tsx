'use client'
import { startLanguage, t, useLanguage } from '@/lib/i18n'

// Design-mode edits can remove live DOM nodes before React reconciles them.
// Remount on Fast Refresh instead of reconciling that externally edited tree.
// @refresh reset

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { MotionConfig } from 'framer-motion'
import { Clock3, Fingerprint, KeyRound, LockKeyhole, Settings2, ShieldCheck, Sparkles, Star, Trash2 } from 'lucide-react'
import { APP_VERSION } from '@/lib/about'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { toast } from 'sonner'
import { messageOf } from '@/lib/types'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useVault, type VaultController } from '@/hooks/use-vault'
import { AuthScreen } from './auth-screen'
import { VaultView } from './vault-view'
import { GeneratorView } from './generator-view'
import { HealthView } from './health-view'
import { SettingsView } from './settings-view'
import { EntryDialog, type Preset } from './entry-dialog'
import { ImportDialog } from './import-dialog'
import { AutofillPicker } from './autofill-picker'
import { CodesView } from './codes-view'
import { TrashDialog } from './trash-dialog'
import { ImportAppsDialog } from './import-apps-dialog'
import { SupportNote } from './support-note'
import useSWR from 'swr'
import { AUTOFILL_REQUEST_KEY, cancelAutofill, getAutofillRequest } from '@/lib/autofill'
import { retryClipboardClear } from '@/lib/clipboard'
import type { Draft, Entry, Tab } from '@/lib/types'
import { cn } from '@/lib/utils'
import { getHealth } from '@/lib/health'
import { Capacitor } from '@capacitor/core'
import { backStep, dismissTopLayer, hapticTap, isDesktop, onBackButton, setHapticLevel } from '@/lib/native'

type Scope = 'all' | 'favorites'
const tabs = [{ id: 'vault' as const, label: 'Vault', icon: KeyRound }, { id: 'codes' as const, label: 'Codes', icon: Clock3 }, { id: 'generator' as const, label: 'Generator', icon: Sparkles }, { id: 'health' as const, label: 'Security', icon: ShieldCheck }, { id: 'settings' as const, label: 'Settings', icon: Settings2 }]

function Workspace({ vault, tab, setTab, scope, offlineReady, onImport, onImportApps }: { vault: VaultController; tab: Tab; setTab: (tab: Tab) => void; scope: Scope; offlineReady: boolean; onImport: () => void; onImportApps: () => void }) {
  // After an auto-lock, an unfinished login reopens where it was left.
  const [editor, setEditor] = useState<{ entry?: Entry; password?: string; preset?: Preset; draft?: Draft['entry'] } | null>(() => {
    const draft = vault.data?.draft
    if (!draft) return null
    const existing = draft.isNew ? undefined : vault.data!.entries.find(item => item.id === draft.entry.id)
    return { entry: existing, draft: draft.entry }
  })
  // Tabs stay mounted once opened, so switching back is instant and keeps their state.
  const [opened, setOpened] = useState<Tab[]>([tab])
  if (!opened.includes(tab)) setOpened([...opened, tab])
  // Slide the new screen in from the side of the tab that was tapped.
  const order = tabs.findIndex(item => item.id === tab)
  const previous = useRef(order)
  const direction = order === previous.current ? 'view-enter' : order > previous.current ? 'view-from-right' : 'view-from-left'
  useEffect(() => { previous.current = order }, [order])
  const view = (id: Tab) => {
    if (id === 'vault') return <VaultView vault={vault} scope={scope} active={tab === 'vault'} onImport={onImportApps} onAdd={preset => setEditor({ preset })} onEdit={entry => setEditor({ entry })} onHealth={() => setTab('health')} onSettings={() => setTab('settings')} />
    if (id === 'codes') return <CodesView vault={vault} onOpenVault={() => setTab('vault')} />
    if (id === 'generator') return <GeneratorView timeout={vault.data!.settings.clipboardTimeout} onUse={password => setEditor({ password })} />
    if (id === 'health') return <HealthView accepted={vault.data!.settings.acceptedReuse} onIgnoreReuse={keys => void vault.setSettings({ ...vault.data!.settings, acceptedReuse: [...new Set([...vault.data!.settings.acceptedReuse, ...keys])] }).then(() => toast.success(t('Ignored. You will be warned again if one of these passwords changes.')), error => toast.error(messageOf(error)))} entries={vault.data!.entries} onEdit={entry => setEditor({ entry })} leakCheck={vault.data!.settings.leakCheck} onLeakCheck={on => void vault.setSettings({ ...vault.data!.settings, leakCheck: on }).catch(error => toast.error(messageOf(error)))} />
    return <SettingsView vault={vault} offlineReady={offlineReady} onImport={onImport} onImportApps={onImportApps} />
  }
  return <>{tabs.filter(item => opened.includes(item.id)).map(item => <div key={item.id} hidden={item.id !== tab} className={cn(item.id === tab && direction, 'lg:h-full')}>{view(item.id)}</div>)}
  {editor && <EntryDialog key={editor.entry?.id ?? editor.draft?.id ?? 'new'} draft={editor.draft} entry={editor.entry} initialPassword={editor.password} preset={editor.preset} onClose={() => setEditor(null)} vault={vault} />}</>
}

export function VaultApp() {
  const vault = useVault()
  // English on the prerendered page, then the device or chosen language. A switch redraws everything below.
  const lang = useLanguage()
  useEffect(() => startLanguage(), [])
  const [tab, setTab] = useState<Tab>('vault')
  const [scope, setScope] = useState<Scope>('all')
  const [trashOpen, setTrashOpen] = useState(false)
  const [importAppsOpen, setImportAppsOpen] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [offlineReady, setOfflineReady] = useState(false)
  useEffect(() => {
    window.addEventListener('focus', retryClipboardClear)
    if (Capacitor.isNativePlatform() || isDesktop()) setOfflineReady(true)
    else if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => setOfflineReady(true)).catch(() => setOfflineReady(false))
    }
    return () => window.removeEventListener('focus', retryClipboardClear)
  }, [])
  const ready = Boolean(vault.data)
  const hapticSettings = vault.data?.settings
  const hapticLevel = hapticSettings ? (hapticSettings.haptics ? hapticSettings.hapticStrength : 'off') : undefined
  useEffect(() => { if (hapticLevel) setHapticLevel(hapticLevel) }, [hapticLevel])
  // Service icon style; CSS reads it from <html>. Left unset (original logos) while locked.
  const iconStyle = vault.data?.settings.iconStyle
  useEffect(() => { if (iconStyle) document.documentElement.dataset.icons = iconStyle }, [iconStyle])
  const { data: autofill } = useSWR(AUTOFILL_REQUEST_KEY, getAutofillRequest, { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false })
  const autofillRef = useRef(autofill)
  autofillRef.current = autofill
  useEffect(() => { setImportOpen(false); setTrashOpen(false); setImportAppsOpen(false) }, [vault.lockVersion])
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [tab, ready])
  const flush = tab === 'vault' || tab === 'codes'
  const switchTab = (next: Tab, nextScope: Scope = 'all') => { if (next !== tab) void hapticTap(); setTab(next); setScope(nextScope) }
  const backState = useRef({ tab, ready })
  backState.current = { tab, ready }
  useEffect(() => {
    const unsubscribe = onBackButton(() => {
      if (dismissTopLayer()) return true
      if (backStep()) return true
      if (autofillRef.current) { void cancelAutofill(); return true }
      if (backState.current.ready && backState.current.tab !== 'vault') { setTab('vault'); return true }
      return false
    })
    return () => { void unsubscribe.then(remove => remove()) }
  }, [])
  const content = vault.isLoading ? <div role="status" className="flex min-h-96 flex-col items-center justify-center gap-4"><Fingerprint className="size-10 text-primary" /><p className="text-sm text-muted-foreground">{t('Opening vault…')}</p></div> : vault.storageError ? <div role="alert" className="panel p-6"><h1 className="page-heading">{t('Your vault could not be opened.')}</h1><p className="mt-4 text-muted-foreground">{t('Local storage is blocked or did not respond. Close other Vault tabs, then try again. In a preview, you can also try opening it in a new tab.')}</p><p className="mt-4 text-sm text-muted-foreground">{t('Do not clear browser data or reset the vault. This error does not mean your saved passwords are gone. A different preview address or browser can have separate storage.')}</p><Button className="mt-5" onClick={() => location.reload()}>{t('Try again')}</Button></div> : ready && autofill ? <AutofillPicker vault={vault} request={autofill} /> : ready ? <Workspace vault={vault} tab={tab} setTab={setTab} scope={scope} offlineReady={offlineReady} onImport={() => setImportOpen(true)} onImportApps={() => setImportAppsOpen(true)} /> : <AuthScreen key={vault.hasVault ? `unlock-${vault.lockVersion}` : 'create'} vault={vault} onImport={() => setImportOpen(true)} />
  const app = ready && !autofill
  // Android and Windows only; never in the autofill picker.
  const supportsNote = (Capacitor.getPlatform() === 'android' || isDesktop() || process.env.NODE_ENV !== 'production')
  return <MotionConfig reducedMotion="user"><div key={lang} className="vault-shell min-h-dvh bg-background font-sans" data-pane={app && !flush ? '' : undefined}>
    {app ? <div className="lg:flex lg:h-dvh lg:gap-3 lg:p-3 lg:pt-[calc(0.75rem+var(--safe-top))]">
      <Sidebar vault={vault} tab={tab} scope={scope} onTab={switchTab} onTrash={() => setTrashOpen(true)} onPrivacy={() => setPrivacy(true)} />
      <div className="min-w-0 flex-1">
        <header className="app-header flex min-h-14 items-center justify-between lg:hidden"><Logo /><Button variant="ghost" size="icon" className="rounded-full" onClick={vault.lock} aria-label={t('Lock vault')}><LockKeyhole /></Button></header>
        {/* One stable wrapper for every tab: swapping elements here remounted the whole workspace. */}
        <div className={cn('lg:h-full', !flush && 'pane lg:overflow-y-auto')}><main className={cn('app-main', flush ? 'app-main-flush pt-2 lg:h-full' : 'mx-auto max-w-4xl pt-4 lg:py-10')}>{content}</main></div>
      </div>
    </div>
    : <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex items-center justify-between px-5 pb-2 pt-[calc(1.25rem+var(--safe-top))] md:px-8"><Logo /><button className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground" onClick={() => setPrivacy(true)}><ShieldCheck className="size-4" />{t('How it’s protected')}</button></header>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-2 md:px-8 md:pt-10">{content}</main>
    </div>}
    <nav aria-label={t('Mobile navigation')} className="tab-bar" hidden={Boolean(autofill) || !ready} style={{ '--tabs': tabs.length, '--tab': Math.max(0, tabs.findIndex(item => item.id === tab)) } as CSSProperties}><span className="tab-indicator" aria-hidden="true" />{tabs.map(item => <button key={item.id} onClick={() => switchTab(item.id)} disabled={!ready} aria-current={ready && tab === item.id ? 'page' : undefined}><span className="tab-icon"><item.icon className="size-[21px]" strokeWidth={ready && tab === item.id ? 2.1 : 1.8} /></span><span>{t(item.label)}</span></button>)}</nav>
    <Dialog open={privacy} onOpenChange={setPrivacy}><DialogContent><DialogHeader><DialogTitle>{t('How Vault protects your data')}</DialogTitle><DialogDescription>{t('What the encryption covers, and its limits.')}</DialogDescription></DialogHeader><div className="flex flex-col gap-4 text-sm leading-relaxed text-muted-foreground"><p>{t('Vault encrypts all entries and settings with AES-256-GCM before writing to IndexedDB. Vault encrypts it with a random 256-bit key. That key is stored locked by your master password or PIN through Argon2id (64 MiB and 3 passes for a password, 128 MiB and 4 passes for a PIN) and, if you set one up, by your 24-word recovery phrase. Older vaults are upgraded the next time you unlock them.')}</p><p>{t('Your master password, PIN and recovery phrase are never saved. Web and Windows keep decryption keys in memory only. Android can remember a session when your lock settings allow it, encrypting the key with Android Keystore. Locking clears remembered sessions and drops decrypted data and key references. There is no account, analytics, or recovery service: only your recovery phrase can reset access. A 6-digit PIN can be guessed by someone who copies your vault file and has time and hardware, so prefer a password if that worries you. If you turn on sync, the sync file is encrypted the same way as the vault.')}</p><p>{t('Keep your device secure and export encrypted backups regularly. Browser extensions, malware, or an already-compromised device can access information while your vault is unlocked. JavaScript cannot guarantee physical memory erasure.')}</p><p>{t('Clipboard erasure is best-effort, including on Android. The Android app uses native clipboard access, background locking and screenshot protection with a bundled WebView interface. All new backups are encrypted. Older unprotected backups and text exports still expose passwords to anyone who has the file and should be replaced. Vault has not been independently security-audited yet.')}</p></div></DialogContent></Dialog>
    {importAppsOpen && ready && <ImportAppsDialog vault={vault} onClose={() => setImportAppsOpen(false)} />}
    {trashOpen && ready && <TrashDialog vault={vault} onClose={() => setTrashOpen(false)} />}
    {importOpen && <ImportDialog open vault={vault} onClose={() => setImportOpen(false)} />}
    <SupportNote unlock={vault.lockVersion} enabled={app && supportsNote} />
    <Toaster />
  </div></MotionConfig>
}

function Logo() {
  return <div className="flex items-center gap-2.5"><span aria-hidden="true" className="flex size-8 items-center justify-center rounded-[10px] bg-primary text-primary-foreground shadow-sm"><Fingerprint className="size-5" strokeWidth={1.8} /></span><span className="app-wordmark text-2xl font-semibold tracking-[-0.06em]">{t('vault')}<span className="text-primary">.</span></span></div>
}

function Sidebar({ vault, tab, scope, onTab, onTrash, onPrivacy }: { vault: VaultController; tab: Tab; scope: Scope; onTab: (tab: Tab, scope?: Scope) => void; onTrash: () => void; onPrivacy: () => void }) {
  const { entries, trash } = vault.data!
  const health = getHealth(entries, Date.now(), vault.data!.settings.acceptedReuse)
  const issues = health.affected.size
  const favorites = entries.filter(entry => entry.favorite).length
  const codes = entries.filter(entry => entry.totp).length
  const item = (active: boolean, label: string, Icon: typeof KeyRound, onClick: () => void, end?: ReactNode) => <button className="nav-item" data-active={active} aria-current={active ? 'page' : undefined} onClick={onClick}><Icon className="size-[18px]" strokeWidth={1.8} /><span>{label}</span>{end !== undefined && end !== false && <span className="ml-auto flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">{end}</span>}</button>
  return <aside className="hidden w-[228px] shrink-0 flex-col py-2 pl-1 lg:flex">
    <div className="flex items-center gap-3 rounded-2xl px-2 py-1.5"><span aria-hidden="true" className="flex size-9 items-center justify-center rounded-[11px] bg-primary text-primary-foreground shadow-sm"><Fingerprint className="size-5" strokeWidth={1.8} /></span><span className="flex min-w-0 flex-col"><span className="text-sm font-semibold leading-tight">{t('Personal vault')}</span><span className="text-xs text-muted-foreground">{t('On this device')}</span></span></div>
    <nav className="mt-5 flex flex-col gap-0.5" aria-label={t('Main navigation')}>
      {item(tab === 'vault' && scope === 'all', t('All items'), KeyRound, () => onTab('vault'), entries.length)}
      {item(tab === 'vault' && scope === 'favorites', t('Favorites'), Star, () => onTab('vault', 'favorites'), favorites)}
      {item(tab === 'codes', t('2FA codes'), Clock3, () => onTab('codes'), codes)}
      {item(tab === 'health', t('Security'), ShieldCheck, () => onTab('health'), health.total > 0 && <><span className={cn('size-1.5 rounded-full', issues ? 'bg-[var(--warning)]' : 'bg-[#3fb26b]')} />{health.score}</>)}
      {item(tab === 'generator', t('Generator'), Sparkles, () => onTab('generator'))}
    </nav>
    <span className="flex-1" />
    <div className="flex flex-col gap-0.5">
      {trash.length > 0 && item(false, t('Recently deleted'), Trash2, onTrash, trash.length)}
      {item(tab === 'settings', t('Settings'), Settings2, () => onTab('settings'))}
      <button className="nav-item" onClick={vault.lock}><LockKeyhole className="size-[18px]" strokeWidth={1.8} /><span>{t('Lock vault')}</span></button>
    </div>
    <div className="mt-2 flex items-center justify-between px-3 text-xs text-muted-foreground"><span>{t('Version')}{' '}{APP_VERSION}</span><button className="flex min-h-8 items-center gap-1 hover:text-foreground" onClick={onPrivacy}><ShieldCheck className="size-3.5" />{t('How it’s protected')}</button></div>
  </aside>
}
