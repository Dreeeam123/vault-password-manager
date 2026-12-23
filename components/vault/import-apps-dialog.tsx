'use client'
import { t } from '@/lib/i18n'

import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { ArrowLeft, Check, FileUp, FolderOpen, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { readImport, type ImportResult } from '@/lib/importers'
import { messageOf } from '@/lib/types'
import { registerPlugin } from '@capacitor/core'
import type { VaultController } from '@/hooks/use-vault'
import { BrandTile } from './brand-tile'

type App = { id: string; name: string; icon?: string; steps: string }
const APPS: App[] = [
  { id: 'bitwarden', name: 'Bitwarden', icon: 'bitwarden', steps: 'Open Bitwarden, choose Tools → Export vault and pick .json or .csv. Leave the file unencrypted.' },
  { id: 'chrome', name: 'Chrome', icon: 'googlechrome', steps: 'In Chrome open Google Password Manager → Settings → Export passwords. Edge: Settings → Passwords → ⋯ → Export passwords.' },
  { id: 'firefox', name: 'Firefox', icon: 'firefoxbrowser', steps: 'Open about:logins, then ⋯ → Export passwords.' },
  { id: 'apple', name: 'Apple', icon: 'apple', steps: 'On a Mac open the Passwords app, then File → Export All Passwords to File.' },
  { id: '1password', name: '1Password', icon: '1password', steps: 'In 1Password 8 for desktop choose File → Export, then the CSV format.' },
  { id: 'proton', name: 'Proton Pass', icon: 'proton', steps: 'In Proton Pass open Settings → Export and choose CSV.' },
  { id: 'other', name: 'Other', steps: 'LastPass, KeePassXC, Dashlane, NordPass and most others can export a CSV file. Any CSV with a password column works.' },
]

const PickFile = registerPlugin<{ open(): Promise<{ cancelled: true } | { cancelled: false; name: string; text: string; size: number }> }>('BackupFile')
const MAX_BYTES = 20_000_000

/** Brings logins over from another password manager. Adds to the vault; never replaces it. */
export function ImportAppsDialog({ vault, onClose }: { vault: VaultController; onClose: () => void }) {
  const [app, setApp] = useState<App | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const android = Capacitor.getPlatform() === 'android'
  const hold = useRef<(() => void) | null>(null)
  const release = () => { hold.current?.(); hold.current = null }
  useEffect(() => () => release(), [])
  useEffect(() => { setResult(null) }, [vault.lockVersion])

  function read(name: string, text: string) {
    setFileName(name)
    try { setResult(readImport(text, vault.data?.entries ?? [])) } catch (error) { setResult(null); setError(messageOf(error)) }
  }
  async function pickAndroid() {
    setError(''); setReading(true)
    const resume = vault.pauseLock()
    try {
      const file = await PickFile.open()
      if (!file.cancelled) { if (file.size > MAX_BYTES) throw new Error(t('The file must be smaller than 20 MB.')); read(file.name, file.text) }
    } catch (error) { setError(messageOf(error)) } finally { resume(); setReading(false) }
  }
  async function save() {
    if (!result?.entries.length) return
    try {
      await vault.importEntries(result.entries)
      toast.success(result.entries.length === 1 ? t('1 login imported. Delete the export file now: it is not encrypted.') : t('{n} logins imported. Delete the export file now: it is not encrypted.', { n: result.entries.length }), { duration: 10000 })
      onClose()
    } catch (error) { setError(messageOf(error)) }
  }

  return <Dialog open onOpenChange={open => { if (!open && !vault.busy && !reading) onClose() }}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{app ? t('Import from {p0}', { p0: app.name }) : t('Import passwords')}</DialogTitle>
        <DialogDescription>{app ? t('Your logins are added to this vault. Nothing is replaced and nothing leaves this device.') : t('Where are your passwords now?')}</DialogDescription>
      </DialogHeader>

      {!app
        ? <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">{APPS.map(item => <li key={item.id}>
            <button type="button" onClick={() => setApp(item)} className="flex w-full flex-col items-start gap-3 rounded-2xl border border-border bg-card p-3.5 text-left text-sm font-medium outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary">
              {item.icon ? <BrandTile entry={{ icon: item.icon, title: item.name, url: '', category: 'Other' }} size="sm" /> : <span className="flex size-9 items-center justify-center rounded-[10px] bg-secondary"><FileUp className="size-4" /></span>}
              {item.name}
            </button>
          </li>)}</ul>
        : <div className="flex flex-col gap-5">
            <ol className="flex flex-col gap-3 text-sm leading-relaxed">
              <li className="flex gap-3"><span className="step-dot">1</span><span>{t(app.steps)}</span></li>
              <li className="flex gap-3"><span className="step-dot">2</span><span>{t('Choose the exported file here.')}</span></li>
            </ol>
            {android
              ? <Button variant="outline" className="h-12 rounded-2xl" disabled={reading || vault.busy} onClick={() => void pickAndroid()}><FolderOpen data-icon="inline-start" />{reading ? t('Reading…') : fileName ? t('Choose another file') : t('Choose file')}</Button>
              : <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border p-4 text-center text-sm transition-colors hover:bg-secondary focus-within:ring-2 focus-within:ring-primary">
                  <FileUp className="size-5 text-muted-foreground" />
                  <span className="font-medium">{fileName || t('Choose the .csv or .json file')}</span>
                  <span className="text-xs text-muted-foreground">{t('Read on this device only')}</span>
                  <input type="file" accept=".csv,.json,text/csv,application/json" className="sr-only" disabled={vault.busy} onClick={event => { event.currentTarget.value = ''; release(); hold.current = vault.pauseLock(); event.currentTarget.addEventListener('cancel', release, { once: true }) }} onChange={event => {
                    release(); setError('')
                    const file = event.target.files?.[0]
                    if (!file) return
                    if (file.size > MAX_BYTES) { setError(t('The file must be smaller than 20 MB.')); return }
                    setReading(true)
                    void file.text().then(text => read(file.name, text)).catch(error => setError(messageOf(error))).finally(() => setReading(false))
                  }} />
                </label>}

            {result && <div role="status" className="flex flex-col gap-2 rounded-2xl border border-border bg-secondary/50 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium"><Check className="size-4 text-primary" />{result.entries.length === 0 ? t('No new logins in this file') : result.entries.length === 1 ? t('1 new login ready to import') : t('{n} new logins ready to import', { n: result.entries.length })}</p>
              <ul className="flex flex-col gap-1 pl-6 text-muted-foreground">
                <li>{t('Recognized as')}{' '}{result.source}</li>
                {result.withCodes > 0 && <li>{result.withCodes} {t('with 2FA codes')}</li>}
                {result.duplicates > 0 && <li>{result.duplicates} {t('already in your vault, skipped')}</li>}
                {result.skipped > 0 && <li>{result.skipped} {t('cards, notes or empty rows skipped')}</li>}
              </ul>
            </div>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"><ShieldAlert className="mt-0.5 size-4 shrink-0" />{t('Export files hold every password in plain text. Delete the file and empty your downloads after importing.')}</p>
            <div className="flex items-center justify-between gap-2">
              <Button variant="ghost" className="rounded-full" disabled={vault.busy} onClick={() => { setApp(null); setResult(null); setFileName(''); setError('') }}><ArrowLeft data-icon="inline-start" />{t('Other app')}</Button>
              <Button className="rounded-full px-5" disabled={!result?.entries.length || vault.busy} onClick={() => void save()}>{vault.busy ? t('Encrypting…') : result?.entries.length ? t('Import {p0}', { p0: result.entries.length }) : t('Import')}</Button>
            </div>
          </div>}
    </DialogContent>
  </Dialog>
}
