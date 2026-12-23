'use client'
import { t } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState } from 'react'
import { parseImportBackup } from '@/lib/transfer'
import { FileCheck2, FolderOpen, LockKeyhole, Upload } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { chooseAndroidBackup, readBrowserBackup, type SelectedBackup } from '@/lib/backup'
import { PasswordInput } from './password-input'
import { PinInput } from './recovery'
import { RecoverDialog } from './auth-screen'
import { hasRecovery, unlockMethodOf } from '@/lib/crypto'
import { messageOf } from '@/lib/types'
import type { VaultController } from '@/hooks/use-vault'

export function ImportDialog({ open, onClose, vault }: { open: boolean; onClose: () => void; vault: VaultController }) {
  const [file, setFile] = useState<SelectedBackup | null>(null)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const backup = useMemo(() => file ? parseImportBackup(file.text) : null, [file])
  const unprotected = backup?.protection === 'none'
  const envelope = backup?.protection === 'password' ? backup.envelope : null
  const pin = unlockMethodOf(envelope) === 'pin'
  const [recovering, setRecovering] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const android = Capacitor.getPlatform() === 'android'

  // A completed picker supplies a new selection; a later lock clears its plaintext.
  useEffect(() => { setPassword(''); setRepeatPassword(''); setConfirmation(''); setFile(null) }, [vault.lockVersion])

  // The browser file input opens its picker on click and reports back via change or cancel.
  const pickerHold = useRef<(() => void) | null>(null)
  const releasePicker = () => { pickerHold.current?.(); pickerHold.current = null }
  useEffect(() => () => releasePicker(), [])

  async function choose(read: () => Promise<SelectedBackup | null>) {
    setReading(true); setError(''); setPassword(''); setRepeatPassword(''); setConfirmation(''); setFile(null)
    const resume = vault.pauseLock()
    try { setFile(await read()) }
    catch (error) { setError(messageOf(error)) }
    finally { resume(); setReading(false) }
  }

  return <Dialog open={open} onOpenChange={value => { if (!value && !vault.busy && !reading) onClose() }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t('Restore a backup')}</DialogTitle>
        <DialogDescription>{t('Choose a .vault backup. Password protection is detected automatically. Text exports cannot be imported.')}</DialogDescription>
      </DialogHeader>
      <form className="flex flex-col gap-5" onSubmit={async event => {
        event.preventDefault(); setError('')
        if (!file || reading || vault.busy) return
        if (vault.hasVault && confirmation !== 'REPLACE') { setError(t('Type REPLACE to confirm.')); return }
        if (unprotected && password !== repeatPassword) { setError(t('New passwords do not match.')); return }
        try { await vault.restore(file.text, password); setPassword(''); setRepeatPassword(''); toast.success(t('Backup restored. This device’s vault is encrypted.')); onClose() }
        catch (error) { setPassword(''); setError(messageOf(error)) }
      }}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="backup-file">{t('Backup file')}</FieldLabel>
            {android
              ? <Button id="backup-file" type="button" variant="outline" disabled={reading || vault.busy} onClick={() => void choose(chooseAndroidBackup)}><FolderOpen data-icon="inline-start" />{reading ? t('Reading backup…') : file ? t('Choose another file') : t('Choose backup file')}</Button>
              : <Input id="backup-file" type="file" disabled={reading || vault.busy} onClick={event => { event.currentTarget.value = ''; releasePicker(); pickerHold.current = vault.pauseLock(); event.currentTarget.addEventListener('cancel', releasePicker, { once: true }) }} onChange={event => {
                releasePicker()
                const selected = event.target.files?.[0]
                if (selected) void choose(() => readBrowserBackup(selected))
              }} />}
            <p className="text-sm leading-relaxed text-muted-foreground">{t('Look in Downloads or the folder where you saved your .vault file. Files are checked by content, not their extension.')}</p>
          </Field>
          {file && <>
            <div role="status" className="flex items-center gap-3 rounded-xl border border-border bg-secondary p-4 text-foreground">
              <FileCheck2 className="size-5 shrink-0 text-primary" />
              <div className="min-w-0"><p className="truncate text-sm font-medium">{file.name}</p><p className="text-sm text-muted-foreground">{unprotected ? t('Unprotected backup') : pin ? t('Protected with a PIN') : t('Password-protected backup')} · {Math.max(1, Math.ceil(file.size / 1024))} {t('KB')}</p></div>
            </div>
            <Field>
              <FieldLabel htmlFor="backup-password">{unprotected ? t('New master password for this device') : pin ? t('The PIN for this backup') : t('The master password for this backup')}</FieldLabel>
              {pin
                ? <PinInput id="backup-password" value={password} onChange={setPassword} disabled={vault.busy} />
                : <PasswordInput id="backup-password" value={password} onChange={event => setPassword(event.target.value)} required autoComplete="off" minLength={unprotected ? 12 : undefined} maxLength={1024} disabled={vault.busy} placeholder={unprotected ? t('At least 12 characters') : t('The password used for this backup')} />}
              <p className="text-sm leading-relaxed text-muted-foreground">{unprotected ? t('No old password is needed. Choose a new one to encrypt the restored vault on this device. The exported file stays unprotected.') : t('The one you used when you exported it.{p0}', { p0: hasRecovery(envelope) ? '' : t(' This backup has no recovery phrase.') })}</p>
              {hasRecovery(envelope) && (!vault.hasVault || confirmation === 'REPLACE') && <button type="button" className="self-start text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setRecovering(true)}>{t('Use the recovery phrase instead')}</button>}
            </Field>
            {unprotected && <Field><FieldLabel htmlFor="repeat-backup-password">{t('Confirm new master password')}</FieldLabel><PasswordInput id="repeat-backup-password" value={repeatPassword} onChange={event => setRepeatPassword(event.target.value)} required autoComplete="off" maxLength={1024} disabled={vault.busy} /></Field>}
            {vault.hasVault && <Field><FieldLabel htmlFor="replace">{t('Type REPLACE to overwrite this device\'s vault')}</FieldLabel><Input id="replace" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" required disabled={vault.busy} /><p className="text-sm text-muted-foreground">{t('All current entries and settings will be replaced. Export a backup first.')}</p></Field>}
          </>}
        </FieldGroup>
        {error && <Alert><AlertDescription role="alert">{error}</AlertDescription></Alert>}
        <Button type="submit" disabled={vault.busy || reading || !file || !password || (unprotected && (password.length < 12 || password !== repeatPassword)) || (vault.hasVault && confirmation !== 'REPLACE')}><Upload data-icon="inline-start" />{vault.busy ? t('Restoring securely…') : t('Restore & unlock')}</Button>
        <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground"><LockKeyhole className="mt-0.5 size-4 shrink-0" />{unprotected ? t('This file contains readable passwords. Keep it private and delete unnecessary copies after restoring.') : t('Encrypted backups need the master password from the time of export. Your vault stays encrypted on this device.')}</p>
      </form>
      {recovering && file && <RecoverDialog vault={vault} backupText={file.text} onClose={() => { setRecovering(false); if (vault.data) onClose() }} />}
    </DialogContent>
  </Dialog>
}
