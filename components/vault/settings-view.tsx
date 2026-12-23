'use client'
import { LANGUAGES, setLanguage, storedLanguage, t, type LanguageChoice } from '@/lib/i18n'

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
  async function update(patch: Partial<Settings>) { try { await vault.setSettings({ ...settings, ...patch }); toast.success(t('Settings saved')) } catch (error) { toast.error(messageOf(error)) } }
  return <div className="flex flex-col gap-8"><header><h1 className="page-heading">{t('Settings')}</h1><p className="mt-1 text-sm text-muted-foreground">{t('Unlock, backups, import and appearance')}</p></header>
    <section><h2 className="eyebrow mb-2.5 px-1">{t('Security')}</h2><div className="form-card">
      <SettingRow icon={<KeyRound className="size-5" />} title={pin ? t('Unlock with PIN') : t('Unlock with master password')} description={pin ? t('Quick to type. Your recovery phrase is the backup if you forget it.') : t('The strongest way to protect your vault.')}><Button variant="outline" onClick={() => setDialog('unlock')}>{t('Change')}<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ScrollText className="size-5" />} title={t('Recovery phrase')} description={vault.recoveryEnabled ? (pin ? t('24 words that open your vault if you forget your PIN.') : t('24 words that open your vault if you forget your password.')) : t('Not set up. A forgotten password means a lost vault.')}><Button variant="outline" onClick={() => setDialog('recovery')}>{vault.recoveryEnabled ? t('Replace') : t('Set up')}<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ShieldCheck className="size-5" />} title={pin ? t('Practice your PIN') : t('Practice your master password')} description={t('Type it once in a while so you never forget it.')}><Button variant="outline" onClick={() => setDialog('verify')}>{t('Test')}<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      {native && <DeviceSettings vault={vault} SettingRow={SettingRow} />}
      <SettingRow icon={<Clock3 className="size-5" />} title={t('Auto-lock')} description={t('Lock after a set time without activity.')}><VaultSelect label={t('Auto-lock time')} value={String(settings.autoLock)} disabled={vault.busy} onChange={value => void update({ autoLock: Number(value) as Settings['autoLock'] })} options={AUTO_LOCK_OPTIONS.map(value => ({ value: String(value), label: value === 0 ? t('Never') : value === 1 ? t('1 minute') : t('{n} minutes', { n: value }) }))} /></SettingRow>
      <SettingRow icon={<DoorOpen className="size-5" />} title={t('Lock when leaving the app')} description={t('What happens when you switch apps or tabs. File pickers still respect the inactivity timeout.')}><VaultSelect label={t('Lock when leaving the app')} value={settings.lockOnLeave} disabled={vault.busy} onChange={value => void update({ lockOnLeave: value as Settings['lockOnLeave'] })} options={[{ value: 'immediately', label: 'Immediately' }, { value: 'auto-lock', label: settings.autoLock === 0 ? 'After the auto-lock time (off)' : settings.autoLock === 1 ? t('After 1 minute') : t('After {n} minutes', { n: settings.autoLock }) }, { value: 'never', label: 'Never' }]} /></SettingRow>
      <SettingRow icon={<Copy className="size-5" />} title={t('Clear clipboard')} description={t('Copied secrets are cleared after this time, also when you switch to another app to paste. Locking the vault yourself clears them at once.')}><VaultSelect label={t('Clipboard timeout')} value={String(settings.clipboardTimeout)} disabled={vault.busy} onChange={value => void update({ clipboardTimeout: Number(value) as Settings['clipboardTimeout'] })} options={CLIPBOARD_OPTIONS.map(value => ({ value: String(value), label: `${value} seconds` }))} /></SettingRow>
      <SettingRow icon={<Globe className="size-5" />} title={t('Leak check')} description={t('Compare passwords with Have I Been Pwned when you tap Check in Security. Only 5 characters of each password’s hash are sent.')}><Switch aria-label={t('Leak check')} checked={settings.leakCheck} disabled={vault.busy} onCheckedChange={checked => void update({ leakCheck: checked })} /></SettingRow>
      <div className="form-row flex items-start gap-3 bg-primary/5 p-5 text-sm leading-relaxed text-muted-foreground"><LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary" /><p>{settings.lockOnLeave === 'never' && settings.autoLock === 0 ? t('Your vault stays unlocked until you lock it yourself. Anyone with this device can read it meanwhile.') : settings.lockOnLeave === 'immediately' ? t('Locks as soon as you leave the app. ') : t('Stays unlocked for up to {p0} after you leave or close the app. ', { p0: settings.autoLock > 0 ? (settings.autoLock === 1 ? t('1 minute') : t('{n} minutes', { n: settings.autoLock })) : t('a while') })}{native ? t(' Remembered sessions use Android Keystore encryption. Screenshot protection is enabled.') : t(' Closing or reloading the app always requires your master password; decryption keys are never saved.')} {t('Clipboard clearing is best-effort.')}</p></div>
    </div></section>
    <section><h2 className="eyebrow mb-2.5 px-1">{t('Appearance')}</h2><div className="form-card p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><h3 className="text-sm font-medium">{t('Mode')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('Light, dark, or follow your device.')}</p></div><ToggleGroup value={[settings.theme]} onValueChange={values => { if (values[0]) vault.setLook({ theme: values[0] as Settings['theme'] }) }}><ToggleGroupItem value="light" aria-label={t('Light theme')}><Sun className="size-4" />{t('Light')}</ToggleGroupItem><ToggleGroupItem value="dark" aria-label={t('Dark theme')}><Moon className="size-4" />{t('Dark')}</ToggleGroupItem><ToggleGroupItem value="system" aria-label={t('System theme')}><Laptop className="size-4" />{t('System')}</ToggleGroupItem></ToggleGroup></div><div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5"><div><h3 className="text-sm font-medium">{t('Service icons')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('Original logos, or white logos on the brand colour.')}</p></div><ToggleGroup value={[settings.iconStyle]} onValueChange={values => { if (values[0]) void update({ iconStyle: values[0] as Settings['iconStyle'] }) }} aria-label={t('Service icons')}><ToggleGroupItem value="original">{t('Original')}</ToggleGroupItem><ToggleGroupItem value="brand">{t('Brand colour')}</ToggleGroupItem></ToggleGroup></div><div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5"><div><h3 className="text-sm font-medium">{t('Language')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('Saved on this device.')}</p></div><VaultSelect label={t('Language')} className="w-48" value={storedLanguage()} onChange={value => setLanguage(value as LanguageChoice)} options={LANGUAGES.map(([value, label]) => ({ value, label: value === 'auto' ? t(label) : label }))} /></div><AppearancePicker value={settings.appearance} onChange={appearance => vault.setLook({ appearance })} /></div>
      {native && <div className="form-card mt-3"><SettingRow icon={<Vibrate className="size-5" />} title={t('Haptics')} description={t('Short clicks when you copy, delete, unlock, switch tabs or flip a switch. Never while scrolling.')}><div className="flex items-center gap-2"><div className="segmented w-60" role="group" aria-label={t('Haptics')}>{HAPTIC_LEVELS.map(([value, label]) => <button key={value} type="button" disabled={vault.busy} aria-pressed={hapticLevel === value} onClick={() => { if (value === hapticLevel) return; setHapticLevel(value); void hapticPreview(value); void update(value === 'off' ? { haptics: false } : { haptics: true, hapticStrength: value }) }}>{t(label)}</button>)}</div><Button variant="outline" size="sm" onClick={() => setHapticTest(true)}>{t('Test')}</Button></div></SettingRow>{hapticLevel !== 'off' && <HapticsOffHint className="mx-4 mb-4" />}</div>}</section>
    {hapticTestOpen && <HapticTestDialog level={hapticLevel} onClose={() => setHapticTest(false)} />}
    <SyncSection vault={vault} />
    <section><h2 className="eyebrow mb-2.5 px-1">{t('Backups & exports')}</h2><div className="form-card">
      <SettingRow icon={<FileUp className="size-5" />} title={t('Import from another app')} description={t('Bitwarden, Chrome, Edge, Firefox, Apple, 1Password, Proton Pass, LastPass, KeePassXC and other CSV exports. Adds to your vault.')}><Button variant="outline" disabled={vault.busy} onClick={onImportApps}>{t('Import')}<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ArrowDownToLine className="size-5" />} title={t('Encrypted backup')} description={pin ? t('Locked with a backup password you choose, or your recovery phrase.') : t('Opens with your current master password or your recovery phrase.')}><Button variant="outline" disabled={vault.busy} onClick={() => setExportOpen('backup')}>{t('Export backup')}<ArrowDownToLine data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<FileSpreadsheet className="size-5" />} title={t('Export to another app')} description={t('A CSV file for Bitwarden, Proton Pass and others. Not encrypted.')}><Button variant="outline" disabled={vault.busy} onClick={() => setExportOpen('csv')}>{t('Export CSV')}<ChevronRight data-icon="inline-end" /></Button></SettingRow>
      <SettingRow icon={<ArrowUpFromLine className="size-5" />} title={t('Restore a backup')} description={t('Import a .vault file and replace this device’s vault.')}><Button variant="outline" disabled={vault.busy} onClick={onImport}>{t('Import')}<ArrowUpFromLine data-icon="inline-end" /></Button></SettingRow>
    </div><p className="mt-3 text-sm leading-relaxed text-muted-foreground">{settings.lastBackupAt ? t('Last backup export: {p0}.', { p0: new Date(settings.lastBackupAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) }) : t('No backup exported yet.')} {t('Keep a password-protected copy outside this device. There is no automatic cloud backup.')}{settings.backupReminderOff && <> {t('The backup reminder is off.')}{' '}<button type="button" className="underline underline-offset-4 hover:text-foreground" onClick={() => void update({ backupReminderOff: false, backupSnoozedUntil: null })}>{t('Turn it back on')}</button></>}</p></section>
    <section><h2 className="eyebrow mb-2.5 px-1">{t('On this device')}</h2><div className="form-card"><StorageStatus /><SettingRow icon={<Trash2 className="size-5" />} title={t('Erase local vault')} description={t('Deletes this device’s entries and settings, not your exported files.')}><Button variant="outline" disabled={vault.busy} onClick={() => setDialog('wipe')}>{t('Erase data')}</Button></SettingRow></div></section>
    {exportOpen && <ExportDialog vault={vault} initial={exportOpen} onClose={() => setExportOpen(null)} />}
    <div className="form-card flex items-start gap-4 p-6"><HardDrive className="mt-1 size-6 shrink-0 text-primary" /><div><h2 className="font-medium">{t('Stored only on this device')}</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t('AES-256-GCM · Argon2id')}<br />{t('No accounts. No tracking. Vault data stays on this device. The optional support link opens an external website.')}</p><p className="mt-3 flex items-center gap-2 text-sm text-primary"><ShieldCheck className="size-4" />{native ? t('Android app · bundled offline · v{APP_VERSION}', { APP_VERSION }) : isDesktop() ? t('Windows app · bundled offline · v{APP_VERSION}', { APP_VERSION }) : offlineReady ? t('Web app v{APP_VERSION} · offline cache ready', { APP_VERSION }) : t('Web app v{APP_VERSION} · offline cache available in production', { APP_VERSION })}</p></div></div>
    <section aria-labelledby="support-heading"><h2 id="support-heading" className="eyebrow mb-2.5 px-1">{t('Support')}</h2><div className="form-card"><SettingRow icon={<Coffee className="size-5" />} title={t('Support VAULT')} description={t('VAULT is free, open source and ad-free, made by one person. A coffee is completely optional and unlocks nothing; every feature stays available to everyone.')}><a className={buttonVariants({ variant: 'outline' })} href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" aria-label={t('Buy me a coffee (opens in your browser)')}>{t('Buy me a coffee')}<ExternalLink data-icon="inline-end" /></a></SettingRow></div></section>
    <p className="text-center text-xs text-muted-foreground/70">{COPYRIGHT.replace('Licensed under GPL-3.0.', t('Licensed under GPL-3.0.'))}</p>
    {dialog === 'verify' && <Dialog open onOpenChange={value => { if (!value && !vault.busy) close() }}><DialogContent><DialogHeader><DialogTitle>{t('Do you still know it?')}</DialogTitle><DialogDescription>{t('Nothing changes. Vault only checks whether this is your current')}{' '}{pin ? t('PIN') : 'master password'}.</DialogDescription></DialogHeader>
      <form className="flex flex-col gap-5" onSubmit={async event => { event.preventDefault(); setError(''); try { await vault.verifyPassword(current); toast.success(pin ? t('Correct. Your PIN works.') : t('Correct. Your master password works.')); close() } catch (error) { setCurrent(''); setError(messageOf(error)) } }}>
        <CurrentSecret vault={vault} id="verify-master" value={current} onChange={setCurrent} />
        {error && <p role="alert" className="text-sm">{error}</p>}<Button type="submit" disabled={vault.busy || !current}>{vault.busy ? t('Checking…') : pin ? t('Check PIN') : t('Check password')}</Button>
      </form>
    </DialogContent></Dialog>}
    {dialog === 'unlock' && <ChangeUnlockDialog vault={vault} onClose={close} />}
    {dialog === 'recovery' && <RecoveryPhraseDialog vault={vault} onClose={close} />}
    {dialog === 'wipe' && <Dialog open onOpenChange={value => { if (!value && !vault.busy) close() }}><DialogContent><DialogHeader><DialogTitle>{t('Erase your local vault?')}</DialogTitle><DialogDescription>{t('This permanently deletes entries and settings on this device. Saved backup files are not deleted. This cannot be undone.')}</DialogDescription></DialogHeader>
      <form className="flex flex-col gap-5" onSubmit={async event => { event.preventDefault(); setError(''); try {
        if (confirmation !== 'DELETE') throw new Error(t('Type DELETE to confirm.')); await vault.wipe()
        close()
      } catch (error) { setCurrent(''); setConfirmation(''); setError(messageOf(error)) } }}>
        <FieldGroup><Field><FieldLabel htmlFor="confirm-wipe">{t('Type DELETE to confirm')}</FieldLabel><Input id="confirm-wipe" value={confirmation} onChange={event => setConfirmation(event.target.value)} required autoComplete="off" /></Field></FieldGroup>
        {error && <p role="alert" className="text-sm">{error}</p>}<Button type="submit" disabled={vault.busy || confirmation !== 'DELETE'}>{vault.busy ? t('Erasing…') : t('Permanently erase vault')}</Button>
      </form>
    </DialogContent></Dialog>}
  </div>
}
