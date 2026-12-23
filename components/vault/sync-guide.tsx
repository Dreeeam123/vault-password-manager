'use client'
import { t } from '@/lib/i18n'

import { useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { ArrowLeft, FolderOpen, FolderPlus, Laptop, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { BrandTile } from './brand-tile'

type Cloud = { id: string; name: string; icon?: string; android: string; windows: string }
const CLOUDS: Cloud[] = [
  { id: 'drive', name: 'Google Drive', icon: 'googledrive', android: 'In the picker, open the menu (☰) and choose Drive. Make a folder called Vault and open it.', windows: 'Install Google Drive for desktop and sign in. It appears as drive G:. Open My Drive and make a folder called Vault.' },
  { id: 'onedrive', name: 'OneDrive', android: 'Install the OneDrive app and sign in. In the picker, open the menu (☰) and choose OneDrive. Make a folder called Vault.', windows: 'OneDrive is built into Windows. Open the OneDrive folder in your user folder and make a folder called Vault.' },
  { id: 'dropbox', name: 'Dropbox', icon: 'dropbox', android: 'Install the Dropbox app and sign in. In the picker, open the menu (☰) and choose Dropbox. Make a folder called Vault.', windows: 'Install the Dropbox app. Open the Dropbox folder in your user folder and make a folder called Vault.' },
  { id: 'syncthing', name: 'Syncthing', icon: 'syncthing', android: 'Share a folder between your devices in Syncthing, then pick that folder. Nothing goes through a company’s cloud.', windows: 'Share a folder between your devices in Syncthing, then pick that folder. Nothing goes through a company’s cloud.' },
]

type Step = 'device' | 'cloud' | 'pick'

/** Walks people through file sync: which device, which cloud, then the system file picker. */
export function SyncGuide({ onClose, onChoose }: { onClose: () => void; onChoose: (create: boolean) => void }) {
  const [step, setStep] = useState<Step>('device')
  const [first, setFirst] = useState(true)
  const [cloud, setCloud] = useState<Cloud | null>(null)
  const android = Capacitor.getPlatform() === 'android'
  const tile = 'flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary'

  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{step === 'device' ? t('Sync between devices') : step === 'cloud' ? t('Where should the file live?') : first ? t('Create the sync file') : t('Choose the sync file')}</DialogTitle>
        <DialogDescription>{step === 'device' ? t('Vault keeps one encrypted file in a folder that your phone and PC both see. The cloud only ever stores ciphertext.') : step === 'cloud' ? t('Use a service you already have on both devices.') : t('Your system’s file picker opens next.')}</DialogDescription>
      </DialogHeader>

      {step === 'device' && <div className="flex flex-col gap-2">
        <button type="button" className={tile} onClick={() => { setFirst(true); setStep('cloud') }}><FolderPlus className="size-5 shrink-0" /><span><span className="block font-medium">{t('This is my first device')}</span><span className="block text-sm text-muted-foreground">{t('Vault creates the sync file here.')}</span></span></button>
        <button type="button" className={tile} onClick={() => { setFirst(false); setStep('cloud') }}><FolderOpen className="size-5 shrink-0" /><span><span className="block font-medium">{t('I already sync on another device')}</span><span className="block text-sm text-muted-foreground">{t('Pick the file that device created.')}</span></span></button>
      </div>}

      {step === 'cloud' && <ul className="grid grid-cols-2 gap-2">{CLOUDS.map(item => <li key={item.id}>
        <button type="button" className="flex w-full flex-col items-start gap-3 rounded-2xl border border-border bg-card p-3.5 text-left text-sm font-medium outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary" onClick={() => { setCloud(item); setStep('pick') }}>
          <BrandTile entry={{ icon: item.icon, title: item.name, url: '', category: 'Other' }} size="sm" />{item.name}
        </button>
      </li>)}</ul>}

      {step === 'pick' && cloud && <div className="flex flex-col gap-5">
        <ol className="flex flex-col gap-3 text-sm leading-relaxed">
          <li className="flex gap-3"><span className="step-dot">1</span><span>{t(android ? cloud.android : cloud.windows)}</span></li>
          <li className="flex gap-3"><span className="step-dot">2</span><span>{first ? t('Save the file there. Vault names it for you.') : t('Choose the file called vault-sync that your other device created.')}</span></li>
          <li className="flex gap-3"><span className="step-dot">3</span><span>{first ? <>{t('Then on your other device: Settings → Set up sync →')}{' '}<b>{t('I already sync on another device')}</b>.</> : t('Enter the master password of your other device once if Vault asks.')}</span></li>
        </ol>
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">{android ? <Smartphone className="mt-0.5 size-4 shrink-0" /> : <Laptop className="mt-0.5 size-4 shrink-0" />}{t('Changes sync while Vault is open. Cloud apps can take a minute to bring the file to the other device.')}</p>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" className="rounded-full" onClick={() => setStep('cloud')}><ArrowLeft data-icon="inline-start" />{t('Back')}</Button>
          <Button className="rounded-full px-5" onClick={() => { onClose(); onChoose(first) }}>{first ? t('Choose folder') : t('Choose file')}</Button>
        </div>
      </div>}
      {step === 'cloud' && <Button variant="ghost" className="self-start rounded-full" onClick={() => setStep('device')}><ArrowLeft data-icon="inline-start" />{t('Back')}</Button>}
    </DialogContent>
  </Dialog>
}
