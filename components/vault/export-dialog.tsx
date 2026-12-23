'use client'
import { t } from '@/lib/i18n'

import { useState } from 'react'
import { Download, FileSpreadsheet, ShieldAlert, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Label } from '@/components/ui/label'
import { backupNotice } from '@/lib/backup'
import { messageOf } from '@/lib/types'
import type { VaultController } from '@/hooks/use-vault'
import { PasswordInput, StrengthMeter } from './password-input'

type Kind = 'backup' | 'csv'

export function ExportDialog({ vault, onClose, initial = 'backup' }: { vault: VaultController; onClose: () => void; initial?: Kind }) {
  const [kind, setKind] = useState<Kind>(initial)
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [secret, setSecret] = useState('')
  const pin = vault.unlockMethod === 'pin'

  async function submit() {
    setError('')
    try {
      if (kind === 'backup') {
        if (pin && password !== confirm) throw new Error(t('The two passwords are not the same.'))
        const saved = await vault.exportBackup(pin ? password : undefined)
        if (!saved) return
        toast.success(backupNotice(saved))
      } else {
        const saved = await vault.exportCsv(secret)
        if (!saved) return
        toast.success(t('CSV file saved. Import it into your other app, then delete it: it is not encrypted.'), { duration: 10000 })
      }
      onClose()
    } catch (error) { setError(messageOf(error)) }
  }

  return <Dialog open onOpenChange={open => { if (!open && !vault.busy) onClose() }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{kind === 'backup' ? t('Save an encrypted backup') : t('Export to another app')}</DialogTitle>
        <DialogDescription>{kind === 'backup' ? t('A .vault file with every login and setting, ready to restore on any device.') : t('A CSV file that Bitwarden, Proton Pass, 1Password and most other apps can import.')}</DialogDescription>
      </DialogHeader>
      <div className="segmented" role="group" aria-label={t('Export type')}>
        <button type="button" aria-pressed={kind === 'backup'} onClick={() => { setKind('backup'); setError('') }}>{t('Encrypted backup')}</button>
        <button type="button" aria-pressed={kind === 'csv'} onClick={() => { setKind('csv'); setError('') }}>{t('CSV file')}</button>
      </div>
      <form className="flex flex-col gap-5" onSubmit={event => { event.preventDefault(); void submit() }}>
        {kind === 'backup' && !pin && <Alert><ShieldCheck /><AlertTitle>{t('Locked with your master password')}</AlertTitle><AlertDescription>{t('The file opens with the master password you use today, or with your recovery phrase.')}</AlertDescription></Alert>}
        {kind === 'backup' && pin && <>
          <p className="text-sm leading-relaxed text-muted-foreground">{t('Your vault opens with a PIN, which is easy to guess once a file leaves this device. Choose a password for this backup. Your recovery phrase opens it too.')}</p>
          <div className="flex flex-col gap-2"><Label htmlFor="backup-password">{t('Backup password')}</Label><PasswordInput id="backup-password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /><StrengthMeter password={password} /></div>
          <div className="flex flex-col gap-2"><Label htmlFor="backup-confirm">{t('Repeat it')}</Label><PasswordInput id="backup-confirm" autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} /></div>
        </>}
        {kind === 'csv' && <>
          <Alert><ShieldAlert /><AlertTitle>{t('Not encrypted')}</AlertTitle><AlertDescription>{t('Anyone who gets this file can read every password. Import it straight into your other app, then delete it. Don’t open it in a spreadsheet.')}</AlertDescription></Alert>
          <div className="flex flex-col gap-2"><Label htmlFor="export-secret">{pin ? t('Enter your PIN to export') : t('Enter your master password to export')}</Label><PasswordInput id="export-secret" autoComplete="current-password" inputMode={pin ? 'numeric' : undefined} value={secret} onChange={event => setSecret(event.target.value)} /></div>
        </>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="h-11 rounded-full" disabled={vault.busy || (kind === 'csv' ? !secret : pin && (!password || !confirm))}>
          {kind === 'backup' ? <Download data-icon="inline-start" /> : <FileSpreadsheet data-icon="inline-start" />}
          {vault.busy ? t('Preparing file…') : kind === 'backup' ? t('Save backup') : t('Export CSV')}
        </Button>
      </form>
    </DialogContent>
  </Dialog>
}
