'use client'

import { useState, type ReactNode } from 'react'
import { ArrowDownToLine, Vibrate, ArrowUpFromLine, ChevronRight, FileUp, Clock3, Coffee, Copy, DoorOpen, ExternalLink, HardDrive, KeyRound, Laptop, LockKeyhole, Moon, ScrollText, ShieldCheck, Sun, Trash2, FileSpreadsheet, Globe } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ChangeUnlockDialog, CurrentSecret, RecoveryPhraseDialog } from './unlock-settings'
import { AppearancePicker } from './appearance-picker'
import { StorageStatus } from './storage-status'
import type { VaultController } from '@/hooks/use-vault'
import { AUTO_LOCK_OPTIONS, CLIPBOARD_OPTIONS, messageOf, type Settings } from '@/lib/types'
import { APP_VERSION, COPYRIGHT } from '@/lib/about'
import { hapticPreview, isDesktop, setHapticLevel, type HapticLevel } from '@/lib/native'
import { Capacitor } from '@capacitor/core'
import { ExportDialog } from './export-dialog'
import { VaultSelect } from './vault-select'
import { DeviceSettings } from './device-settings'
import { HapticTestDialog } from './haptic-test'
import { HapticsOffHint } from './haptics-hint'
import { SUPPORT_URL } from '@/lib/support'
import { SyncSection } from './sync-section'

const HAPTIC_LEVELS: [HapticLevel, string][] = [['off', 'Off'], ['subtle', 'Subtle'], ['strong', 'Strong']]

function SettingRow({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children: ReactNode }) {
  return <div className="form-row flex flex-col items-stretch justify-between gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5"><div className="flex items-start gap-3.5"><span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-secondary text-muted-foreground [&_svg]:size-[18px]">{icon}</span><div className="min-w-0"><h3 className="text-sm font-medium">{title}</h3><p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{description}</p></div></div><div className="shrink-0 self-end sm:self-center">{children}</div></div>
}
export function SettingsView({ vault, offlineReady, onImport, onImportApps }: { vault: VaultController; offlineReady: boolean; onImport: () => void; onImportApps: () => void }) {
  const settings = vault.data!.settings
  const pin = vault.unlockMethod === 'pin'
  const native = Capacitor.isNativePlatform()
  const hapticLevel: HapticLevel = settings.haptics ? settings.hapticStrength : 'off'
  const [hapticTestOpen, setHapticTest] = useState(false)
  const [exportOpen, setExportOpen] = useState<'backup' | 'csv' | null>(null)
  const [dialog, setDialog] = useState<'unlock' | 'recovery' | 'verify' | 'wipe' | null>(null)
  const [current, setCurrent] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const close = () => { setDialog(null); setCurrent(''); setConfirmation(''); setError('') }
  async function update(patch: Partial<Settings>) { try { await vault.setSettings({ ...settings, ...patch }); toast.success('Settings saved') } catch (error) { toast.error(messageOf(error)) } }
  return <div className="flex flex-col gap-8"><header><h1 className="page-heading">Settings</h1><p className="mt-1 text-sm text-muted-foreground">Unlock, backups, import and appearance</p></header>
    <section><h2 className="eyebrow mb-2.5 px-1">Security</h2><div className="form-card">
      <SettingRow icon={<KeyRound className="size-5" />} title={pin ? 'Unlock with PIN' : 'Unlock with master password'} description={pin ? 'Quick to type. Your recovery phrase is the backup if you forget it.' : 'The strongest way to protect your vault.'}><Button variant="outline" onClick={() => setDialog('unlock')}>Change<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ScrollText className="size-5" />} title="Recovery phrase" description={vault.recoveryEnabled ? '24 words that open your vault if you forget your ' + (pin ? 'PIN.' : 'password.') : 'Not set up. A forgotten password means a lost vault.'}><Button variant="outline" onClick={() => setDialog('recovery')}>{vault.recoveryEnabled ? 'Replace' : 'Set up'}<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ShieldCheck className="size-5" />} title={pin ? 'Practice your PIN' : 'Practice your master password'} description="Type it once in a while so you never forget it."><Button variant="outline" onClick={() => setDialog('verify')}>Test<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      {native && <DeviceSettings vault={vault} SettingRow={SettingRow} />}
      <SettingRow icon={<Clock3 className="size-5" />} title="Auto-lock" description="Lock after a set time without activity."><VaultSelect label="Auto-lock time" value={String(settings.autoLock)} disabled={vault.busy} onChange={value => void update({ autoLock: Number(value) as Settings['autoLock'] })} options={AUTO_LOCK_OPTIONS.map(value => ({ value: String(value), label: value === 0 ? 'Never' : `${value} ${value === 1 ? 'minute' : 'minutes'}` }))} /></SettingRow>
      <SettingRow icon={<DoorOpen className="size-5" />} title="Lock when leaving the app" description="What happens when you switch apps or tabs. File pickers still respect the inactivity timeout."><VaultSelect label="Lock when leaving the app" value={settings.lockOnLeave} disabled={vault.busy} onChange={value => void update({ lockOnLeave: value as Settings['lockOnLeave'] })} options={[{ value: 'immediately', label: 'Immediately' }, { value: 'auto-lock', label: settings.autoLock === 0 ? 'After the auto-lock time (off)' : `After ${settings.autoLock} ${settings.autoLock === 1 ? 'minute' : 'minutes'}` }, { value: 'never', label: 'Never' }]} /></SettingRow>
      <SettingRow icon={<Copy className="size-5" />} title="Clear clipboard" description="Copied secrets are cleared after this time and whenever the vault locks."><VaultSelect label="Clipboard timeout" value={String(settings.clipboardTimeout)} disabled={vault.busy} onChange={value => void update({ clipboardTimeout: Number(value) as Settings['clipboardTimeout'] })} options={CLIPBOARD_OPTIONS.map(value => ({ value: String(value), label: `${value} seconds` }))} /></SettingRow>
      <SettingRow icon={<Globe className="size-5" />} title="Leak check" description="Compare passwords with Have I Been Pwned when you tap Check in Security. Only 5 characters of each password’s hash are sent."><Switch aria-label="Leak check" checked={settings.leakCheck} disabled={vault.busy} onCheckedChange={checked => void update({ leakCheck: checked })} /></SettingRow>
      <div className="form-row flex items-start gap-3 bg-primary/5 p-5 text-sm leading-relaxed text-muted-foreground"><LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary" /><p>{settings.lockOnLeave === 'never' && settings.autoLock === 0 ? 'Your vault stays unlocked until you lock it yourself. Anyone with this device can read it meanwhile.' : settings.lockOnLeave === 'immediately' ? 'Locks as soon as you leave the app. ' : `Stays unlocked for up to ${settings.autoLock > 0 ? `${settings.autoLock} ${settings.autoLock === 1 ? 'minute' : 'minutes'}` : 'a while'} after you leave or close the app. `}{native ? ' Remembered sessions use Android Keystore encryption. Screenshot protection is enabled.' : ' Closing or reloading the app always requires your master password; decryption keys are never saved.'} Clipboard clearing is best-effort.</p></div>
    </div></section>
    <section><h2 className="eyebrow mb-2.5 px-1">Appearance</h2><div className="form-card p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><h3 className="text-sm font-medium">Mode</h3><p className="mt-1 text-sm text-muted-foreground">Light, dark, or follow your device.</p></div><ToggleGroup value={[settings.theme]} onValueChange={values => { if (values[0]) vault.setLook({ theme: values[0] as Settings['theme'] }) }}><ToggleGroupItem value="light" aria-label="Light theme"><Sun className="size-4" />Light</ToggleGroupItem><ToggleGroupItem value="dark" aria-label="Dark theme"><Moon className="size-4" />Dark</ToggleGroupItem><ToggleGroupItem value="system" aria-label="System theme"><Laptop className="size-4" />System</ToggleGroupItem></ToggleGroup></div><div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5"><div><h3 className="text-sm font-medium">Service icons</h3><p className="mt-1 text-sm text-muted-foreground">Original logos, or white logos on the brand colour.</p></div><ToggleGroup value={[settings.iconStyle]} onValueChange={values => { if (values[0]) void update({ iconStyle: values[0] as Settings['iconStyle'] }) }} aria-label="Service icons"><ToggleGroupItem value="original">Original</ToggleGroupItem><ToggleGroupItem value="brand">Brand colour</ToggleGroupItem></ToggleGroup></div><AppearancePicker value={settings.appearance} onChange={appearance => vault.setLook({ appearance })} /></div>
      {native && <div className="form-card mt-3"><SettingRow icon={<Vibrate className="size-5" />} title="Haptics" description="Short clicks when you copy, delete, unlock, switch tabs or flip a switch. Never while scrolling."><div className="flex items-center gap-2"><div className="segmented w-60" role="group" aria-label="Haptics">{HAPTIC_LEVELS.map(([value, label]) => <button key={value} type="button" disabled={vault.busy} aria-pressed={hapticLevel === value} onClick={() => { if (value === hapticLevel) return; setHapticLevel(value); void hapticPreview(value); void update(value === 'off' ? { haptics: false } : { haptics: true, hapticStrength: value }) }}>{label}</button>)}</div><Button variant="outline" size="sm" onClick={() => setHapticTest(true)}>Test</Button></div></SettingRow>{hapticLevel !== 'off' && <HapticsOffHint className="mx-4 mb-4" />}</div>}</section>
    {hapticTestOpen && <HapticTestDialog level={hapticLevel} onClose={() => setHapticTest(false)} />}
    <SyncSection vault={vault} />
    <section><h2 className="eyebrow mb-2.5 px-1">Backups & exports</h2><div className="form-card">
      <SettingRow icon={<FileUp className="size-5" />} title="Import from another app" description="Bitwarden, Chrome, Edge, Firefox, Apple, 1Password, Proton Pass, LastPass, KeePassXC and other CSV exports. Adds to your vault."><Button variant="outline" disabled={vault.busy} onClick={onImportApps}>Import<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ArrowDownToLine className="size-5" />} title="Encrypted backup" description={pin ? 'Locked with a backup password you choose, or your recovery phrase.' : 'Opens with your current master password or your recovery phrase.'}><Button variant="outline" disabled={vault.busy} onClick={() => setExportOpen('backup')}>Export backup<ArrowDownToLine data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<FileSpreadsheet className="size-5" />} title="Export to another app" description="A CSV file for Bitwarden, Proton Pass and others. Not encrypted."><Button variant="outline" disabled={vault.busy} onClick={() => setExportOpen('csv')}>Export CSV<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ArrowUpFromLine className="size-5" />} title="Restore a backup" description="Import a .vault file and replace this device’s vault."><Button variant="outline" disabled={vault.busy} onClick={onImport}>Import<ArrowUpFromLine data-icon="inline-end" /></Button></SettingRow>
    </div><p className="mt-3 text-sm leading-relaxed text-muted-foreground">{settings.lastBackupAt ? `Last backup export: ${new Date(settings.lastBackupAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.` : 'No backup exported yet.'} Keep a password-protected copy outside this device. There is no automatic cloud backup.{settings.backupReminderOff && <> The backup reminder is off. <button type="button" className="underline underline-offset-4 hover:text-foreground" onClick={() => void update({ backupReminderOff: false, backupSnoozedUntil: null })}>Turn it back on</button></>}</p></section>
    <section><h2 className="eyebrow mb-2.5 px-1">On this device</h2><div className="form-card"><StorageStatus /><SettingRow icon={<Trash2 className="size-5" />} title="Erase local vault" description="Deletes this device’s entries and settings, not your exported files."><Button variant="outline" disabled={vault.busy} onClick={() => setDialog('wipe')}>Erase data</Button></SettingRow></div></section>
    {exportOpen && <ExportDialog vault={vault} initial={exportOpen} onClose={() => setExportOpen(null)} />}
    <div className="form-card flex items-start gap-4 p-6"><HardDrive className="mt-1 size-6 shrink-0 text-primary" /><div><h2 className="font-medium">Stored only on this device</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">AES-256-GCM · Argon2id<br />No accounts. No tracking. Vault data stays on this device. The optional support link opens an external website.</p><p className="mt-3 flex items-center gap-2 text-sm text-primary"><ShieldCheck className="size-4" />{native ? `Android app · bundled offline · v${APP_VERSION}` : isDesktop() ? `Windows app · bundled offline · v${APP_VERSION}` : offlineReady ? `Web app v${APP_VERSION} · offline cache ready` : `Web app v${APP_VERSION} · offline cache available in production`}</p></div></div>
    <section aria-labelledby="support-heading"><h2 id="support-heading" className="eyebrow mb-2.5 px-1">Support</h2><div className="form-card"><SettingRow icon={<Coffee className="size-5" />} title="Support VAULT" description="VAULT is free, open source and ad-free, made by one person. A coffee is completely optional and unlocks nothing; every feature stays available to everyone."><a className={buttonVariants({ variant: 'outline' })} href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" aria-label="Buy me a coffee (opens in your browser)">Buy me a coffee<ExternalLink data-icon="inline-end" /></a></SettingRow></div></section>
    <p className="text-center text-xs text-muted-foreground/70">{COPYRIGHT}</p>
    {dialog === 'verify' && <Dialog open onOpenChange={value => { if (!value && !vault.busy) close() }}><DialogContent><DialogHeader><DialogTitle>Do you still know it?</DialogTitle><DialogDescription>Nothing changes. Vault only checks whether this is your current {pin ? 'PIN' : 'master password'}.</DialogDescription></DialogHeader>
      <form className="flex flex-col gap-5" onSubmit={async event => { event.preventDefault(); setError(''); try { await vault.verifyPassword(current); toast.success(pin ? 'Correct. Your PIN works.' : 'Correct. Your master password works.'); close() } catch (error) { setCurrent(''); setError(messageOf(error)) } }}>
        <CurrentSecret vault={vault} id="verify-master" value={current} onChange={setCurrent} />
        {error && <p role="alert" className="text-sm">{error}</p>}<Button type="submit" disabled={vault.busy || !current}>{vault.busy ? 'Checking…' : pin ? 'Check PIN' : 'Check password'}</Button>
      </form>
    </DialogContent></Dialog>}
    {dialog === 'unlock' && <ChangeUnlockDialog vault={vault} onClose={close} />}
    {dialog === 'recovery' && <RecoveryPhraseDialog vault={vault} onClose={close} />}
    {dialog === 'wipe' && <Dialog open onOpenChange={value => { if (!value && !vault.busy) close() }}><DialogContent><DialogHeader><DialogTitle>Erase your local vault?</DialogTitle><DialogDescription>This permanently deletes entries and settings on this device. Saved backup files are not deleted. This cannot be undone.</DialogDescription></DialogHeader>
      <form className="flex flex-col gap-5" onSubmit={async event => { event.preventDefault(); setError(''); try {
        if (confirmation !== 'DELETE') throw new Error('Type DELETE to confirm.'); await vault.wipe()
        close()
      } catch (error) { setCurrent(''); setConfirmation(''); setError(messageOf(error)) } }}>
        <FieldGroup><Field><FieldLabel htmlFor="confirm-wipe">Type DELETE to confirm</FieldLabel><Input id="confirm-wipe" value={confirmation} onChange={event => setConfirmation(event.target.value)} required autoComplete="off" /></Field></FieldGroup>
        {error && <p role="alert" className="text-sm">{error}</p>}<Button type="submit" disabled={vault.busy || confirmation !== 'DELETE'}>{vault.busy ? 'Erasing…' : 'Permanently erase vault'}</Button>
      </form>
    </DialogContent></Dialog>}
  </div>
}
