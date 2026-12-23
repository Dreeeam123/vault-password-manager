'use client'
import { t } from '@/lib/i18n'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { PasswordInput, StrengthMeter } from './password-input'
import { PhraseCheck, PhraseGrid, PinInput, usePhraseCheck } from './recovery'
import { MethodSwitch } from './auth-screen'
import type { VaultController } from '@/hooks/use-vault'
import { makeRecoveryPhrase, type UnlockMethod } from '@/lib/crypto'
import { messageOf } from '@/lib/types'

/** The current password or PIN, in the field that fits it. */
export function CurrentSecret({ vault, value, onChange, id }: { vault: VaultController; value: string; onChange: (value: string) => void; id: string }) {
  return vault.unlockMethod === 'pin'
    ? <Field><FieldLabel htmlFor={id}>{t('Current PIN')}</FieldLabel><PinInput id={id} value={value} onChange={onChange} /></Field>
    : <Field><FieldLabel htmlFor={id}>{t('Current master password')}</FieldLabel><PasswordInput id={id} value={value} onChange={event => onChange(event.target.value)} required maxLength={1024} autoComplete="current-password" /></Field>
}

export function ChangeUnlockDialog({ vault, onClose }: { vault: VaultController; onClose: () => void }) {
  const [method, setMethod] = useState<UnlockMethod>(vault.unlockMethod)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const needsPhrase = method === 'pin' && !vault.recoveryEnabled
  return <Dialog open onOpenChange={open => { if (!open && !vault.busy) onClose() }}><DialogContent>
    <DialogHeader><DialogTitle>{t('Change how you unlock')}</DialogTitle><DialogDescription>{vault.unlockMethod === 'pin' ? t('Your recovery phrase and fingerprint unlock keep working. Backups you exported earlier still open with the old PIN.') : t('Your recovery phrase and fingerprint unlock keep working. Backups you exported earlier still open with the old password.')}</DialogDescription></DialogHeader>
    <form className="flex flex-col gap-5" onSubmit={async event => {
      event.preventDefault(); setError('')
      try {
        if (next !== confirm) throw new Error(method === 'pin' ? t('The two PINs do not match.') : t('The two passwords do not match.'))
        await vault.changePassword(current, next, method)
        toast.success(method === 'pin' ? t('PIN saved.') : t('Master password saved.'))
        onClose()
      } catch (cause) { setCurrent(''); setNext(''); setConfirm(''); setError(messageOf(cause)) }
    }}>
      <MethodSwitch value={method} onChange={value => { setMethod(value); setNext(''); setConfirm('') }} />
      {needsPhrase
        ? <p className="rounded-xl bg-secondary p-4 text-sm leading-relaxed text-muted-foreground">{t('A PIN needs a recovery phrase. Set one up first under Recovery phrase.')}</p>
        : <FieldGroup>
          <CurrentSecret vault={vault} id="current-secret" value={current} onChange={setCurrent} />
          {method === 'pin'
            ? <><Field><FieldLabel htmlFor="new-pin">{t('New PIN')}</FieldLabel><PinInput id="new-pin" value={next} onChange={setNext} /></Field><Field><FieldLabel htmlFor="confirm-pin">{t('Repeat new PIN')}</FieldLabel><PinInput id="confirm-pin" value={confirm} onChange={setConfirm} /></Field></>
            : <><Field><FieldLabel htmlFor="new-master">{t('New master password')}</FieldLabel><PasswordInput id="new-master" value={next} onChange={event => setNext(event.target.value)} required maxLength={1024} autoComplete="new-password" /><StrengthMeter password={next} /></Field><Field><FieldLabel htmlFor="confirm-new">{t('Repeat it')}</FieldLabel><PasswordInput id="confirm-new" value={confirm} onChange={event => setConfirm(event.target.value)} required maxLength={1024} autoComplete="new-password" /></Field></>}
        </FieldGroup>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!needsPhrase && <Button type="submit" disabled={vault.busy || !current || !next}>{vault.busy ? t('Saving…') : method === 'pin' ? t('Save PIN') : t('Save master password')}</Button>}
    </form>
  </DialogContent></Dialog>
}

export function RecoveryPhraseDialog({ vault, onClose }: { vault: VaultController; onClose: () => void }) {
  const [step, setStep] = useState<'confirm' | 'show' | 'check'>('confirm')
  const [current, setCurrent] = useState('')
  const [error, setError] = useState('')
  const phrase = useMemo(() => makeRecoveryPhrase(), [])
  const check = usePhraseCheck(phrase)
  const replacing = vault.recoveryEnabled
  async function save(value: string | null) {
    setError('')
    try {
      await vault.setRecovery(current, value)
      toast.success(value ? t('Recovery phrase saved. The old one no longer works.') : t('Recovery phrase turned off.'))
      onClose()
    } catch (cause) { setError(messageOf(cause)); setStep('confirm'); setCurrent('') }
  }
  return <Dialog open onOpenChange={open => { if (!open && !vault.busy) onClose() }}><DialogContent className="sm:max-w-xl">
    <DialogHeader><DialogTitle>{replacing ? t('Replace your recovery phrase') : t('Set up a recovery phrase')}</DialogTitle><DialogDescription>
      {step === 'confirm' && (replacing ? t('You get 24 new words. The old ones stop working.') : t('If you forget how to unlock, 24 words written on paper open your vault.'))}
      {step === 'show' && t('Write the words down in order. Anyone who has them can open your vault.')}
      {step === 'check' && t('Type these words from what you wrote down.')}
    </DialogDescription></DialogHeader>
    {step === 'confirm' && <form className="flex flex-col gap-5" onSubmit={async event => {
      event.preventDefault(); setError('')
      try { await vault.verifyPassword(current); setStep('show') } catch (cause) { setCurrent(''); setError(messageOf(cause)) }
    }}>
      <CurrentSecret vault={vault} id="recovery-current" value={current} onChange={setCurrent} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={!current || vault.busy}>{vault.busy ? t('Checking…') : t('Show new words')}</Button>
      {replacing && vault.unlockMethod === 'password' && <Button type="button" variant="ghost" disabled={!current || vault.busy} onClick={() => void save(null)}>{t('Turn off recovery')}</Button>}
    </form>}
    {step === 'show' && <div className="flex flex-col gap-5"><PhraseGrid phrase={phrase} /><Button onClick={() => setStep('check')}>{t('I wrote it down')}</Button></div>}
    {step === 'check' && <form className="flex flex-col gap-5" onSubmit={event => { event.preventDefault(); if (check.correct) void save(phrase) }}>
      <PhraseCheck check={check} />
      <Button type="submit" disabled={!check.correct || vault.busy}>{vault.busy ? t('Saving…') : t('Save recovery phrase')}</Button>
      <Button type="button" variant="ghost" onClick={() => setStep('show')}>{t('Show the words again')}</Button>
    </form>}
  </DialogContent></Dialog>
}
