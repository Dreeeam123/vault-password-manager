'use client'
import { t } from '@/lib/i18n'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, History, ImagePlus, LockKeyhole, PencilLine, RefreshCw, RotateCcw, ScanQrCode, Star, Trash2, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { CountdownRing, useTotp } from './totp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CopyButton } from './copy-button'
import { Textarea } from '@/components/ui/textarea'
import { PasswordInput, StrengthMeter } from './password-input'
import { ServicePicker } from './service-picker'
import { VaultSelect } from './vault-select'
import { TagInput } from './tag-input'
import { generatePassword } from '@/lib/generator'
import { copySecret } from '@/lib/clipboard'
import { hapticTrash } from '@/lib/native'
import { allTags, CATEGORIES, SIGN_IN_PROVIDERS, type Draft, entrySchema, messageOf, normalizeUrl, withPasswordHistory, type Entry } from '@/lib/types'
import { TRASH_DAYS } from '@/lib/trash'
import { parseTotp } from '@/lib/totp'
import { qrProblem, readQrImage } from '@/lib/qr'
import type { VaultController } from '@/hooks/use-vault'

const FIELD_LABELS = { title: 'Title', username: 'Username', password: 'Password', url: 'Website', notes: 'Notes', category: 'Category', icon: 'Icon', tags: 'Tags', favorite: 'Favorite', totp: '2FA setup key' } as const

function changedFields(before: Entry | undefined, after: Entry) {
  if (!before) return []
  return (Object.keys(FIELD_LABELS) as (keyof typeof FIELD_LABELS)[]).filter(key => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)).map(key => t(FIELD_LABELS[key]))
}

/** A service to start a new login from: its name, website and icon. */
export type Preset = { title: string; url: string; icon: string }

export function EntryDialog({ entry, onClose: close, vault, initialPassword = '', preset, draft }: { entry?: Entry; onClose: () => void; vault: VaultController; initialPassword?: string; preset?: Preset; draft?: Draft['entry'] }) {
  // Leaving the editor (save, cancel, delete) drops any saved draft.
  const onClose = () => { if (vault.data?.draft) void vault.saveDraft(null).catch(() => undefined); close() }
  const [form, setForm] = useState<Entry>(() => (draft as Entry | undefined) ?? entry ?? { id: crypto.randomUUID(), title: preset?.title ?? '', username: '', password: initialPassword, url: preset?.url ?? '', icon: preset?.icon, notes: '', category: 'Personal' as const, tags: [], favorite: false, createdAt: new Date().toISOString(), modifiedAt: new Date().toISOString(), passwordChangedAt: new Date().toISOString() })
  const [error, setError] = useState('')
  // Typing is kept as an encrypted draft inside the vault, so an auto-lock does not lose it.
  const initial = useRef(JSON.stringify(form))
  useEffect(() => {
    const now = JSON.stringify(form)
    if (now === initial.current && !draft) return
    const timer = window.setTimeout(() => { void vault.saveDraft({ isNew: !entry, entry: form }).catch(() => undefined) }, 1200)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])
  const existingTags = useMemo(() => allTags(vault.data?.entries ?? []), [vault.data?.entries])
  // An existing password stays read-only until the user explicitly chooses to change it.
  const [passwordLocked, setPasswordLocked] = useState(Boolean(entry?.password))
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const timeout = vault.data?.settings.clipboardTimeout
  const changes = changedFields(entry, form)
  const unchanged = Boolean(entry) && changes.length === 0
  const passwordChanged = Boolean(entry) && form.password !== entry?.password
  const history = entry?.passwordHistory ?? []
  function patch<K extends keyof Entry>(key: K, value: Entry[K]) { setForm(current => ({ ...current, [key]: value })) }
  function setPassword(password: string) { patch('password', password); setConfirmEmpty(false) }
  function restorePassword() { if (entry) { setPassword(entry.password); setPasswordLocked(Boolean(entry.password)) } }
  function unlockPassword() { setPasswordLocked(false); requestAnimationFrame(() => document.getElementById('entry-password')?.focus()) }
  async function moveToTrash() {
    if (!entry) return
    try {
      await vault.deleteEntry(entry.id)
      void hapticTrash()
      toast.success(t('Moved to trash. Recoverable for {TRASH_DAYS} days.', { TRASH_DAYS }), { action: { label: 'Undo', onClick: () => { vault.restoreEntry(entry.id).then(() => toast.success(t('Login restored.')), error => toast.error(messageOf(error))) } } })
      onClose()
    } catch (error) { setError(messageOf(error)) }
  }

  const totpValid = Boolean(form.totp?.trim() && parseTotp(form.totp))
  const [scanning, setScanning] = useState(false)
  const scanHold = useRef<(() => void) | null>(null)
  const releaseScan = () => { scanHold.current?.(); scanHold.current = null }
  useEffect(() => releaseScan, [])
  async function scan(image: Blob) {
    setScanning(true); setError('')
    try {
      const text = await readQrImage(image)
      if (!text) { setError(t('No QR code found in that image. Try a sharper screenshot, or copy the setup key instead.')); return }
      const problem = qrProblem(text) ?? (parseTotp(text) ? null : t('That QR code holds no valid 2FA key.'))
      if (problem) { setError(problem); return }
      // otpauth://totp/Issuer:account?issuer=Issuer — fill name and username only where still empty.
      const url = new URL(text)
      const label = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      const issuer = (url.searchParams.get('issuer') ?? label.split(':')[0] ?? '').trim().slice(0, 200)
      const account = (label.includes(':') ? label.slice(label.indexOf(':') + 1) : label).trim().slice(0, 1000)
      setForm(current => ({ ...current, totp: text, title: current.title.trim() ? current.title : issuer, username: current.username.trim() ? current.username : account }))
      toast.success(t('2FA key added from the QR code. Check that the code matches the website.'))
    } catch (error) { setError(messageOf(error)) } finally { setScanning(false) }
  }
  const row = 'form-row flex flex-col gap-1 px-4 py-3'
  const label = 'text-xs font-medium text-muted-foreground'
  return <Dialog open onOpenChange={value => { if (!value && !vault.busy) onClose() }}><DialogContent className="entry-editor flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl" showCloseButton={false}>
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={async event => {
      event.preventDefault(); setError('')
      if (entry?.password && !form.password && !confirmEmpty) { setConfirmEmpty(true); return }
      const now = new Date().toISOString()
      const totp = form.totp?.trim() || undefined
      if (totp && !parseTotp(totp)) { setError(t('That 2FA setup key is not valid. Copy the key shown next to the QR code: letters A–Z and digits 2–7.')); return }
      const result = entrySchema.safeParse({ ...form, totp, url: normalizeUrl(form.url), title: form.title.trim(), tags: [...new Set(form.tags.map(tag => tag.trim()).filter(Boolean))], modifiedAt: now, passwordChangedAt: entry && entry.password === form.password ? entry.passwordChangedAt : now })
      if (!result.success) { setError(result.error.issues[0].message); return }
      try {
        await vault.saveEntry(withPasswordHistory(entry, result.data, now))
        if (entry) toast.success(t('Changes encrypted and saved.'), { action: { label: 'Undo', onClick: () => { vault.saveEntry(entry).then(() => toast.success(t('Change undone.')), error => toast.error(messageOf(error))) } } })
        else toast.success(t('Login added to your vault.'))
        onClose()
      } catch (error) { setError(messageOf(error)) }
    }}>
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Button type="button" variant="ghost" className="rounded-full" onClick={onClose} disabled={vault.busy}>{t('Cancel')}</Button>
        <div className="min-w-0 flex-1 text-center"><DialogTitle className="text-base">{entry ? t('Edit login') : t('New login')}</DialogTitle><DialogDescription className="sr-only">{entry ? t('The password stays locked until you choose to change it. Changes are encrypted on save.') : t('Saved encrypted on this device.')}</DialogDescription></div>
        <Button type="submit" className="rounded-full px-5" disabled={vault.busy || unchanged}>{vault.busy ? t('Saving…') : t('Save')}</Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-5 pt-5 sm:px-6">
        <div className="flex items-center gap-4">
          <ServicePicker compact entry={form} selected={form.icon} category={form.category} disabled={vault.busy} onSelect={icon => setForm(current => ({ ...current, icon: icon?.slug, title: current.title || icon?.title || '' }))} />
          <div className="min-w-0 flex-1"><label htmlFor="entry-title" className="sr-only">{t('Title')}</label><input id="entry-title" className="w-full bg-transparent text-2xl font-semibold tracking-[-0.03em] outline-none placeholder:text-muted-foreground/60" placeholder={t('Name, e.g. GitHub')} value={form.title} onChange={event => patch('title', event.target.value)} maxLength={200} required autoFocus={!entry} autoComplete="off" /><p className="text-sm text-muted-foreground">{entry ? t('Tap the icon to change it') : t('Tap the icon to pick a service')}</p></div>
        </div>
        <div className="-mt-2 flex items-center gap-3 text-xs">
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-2.5 font-medium text-foreground hover:bg-secondary focus-within:ring-2 focus-within:ring-primary">
            <ImagePlus className="size-3.5" aria-hidden="true" />{form.customIcon ? t('Change own image') : t('Use your own image')}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onClick={event => { event.currentTarget.value = '' }} onChange={event => { const file = event.target.files?.[0]; if (file) void ownIcon(file).then(icon => patch('customIcon', icon), () => setError(t('This image could not be used. Try a PNG or JPEG.'))) }} />
          </label>
          {form.customIcon && <button type="button" className="min-h-9 rounded-full px-2.5 text-muted-foreground hover:bg-secondary" onClick={() => patch('customIcon', undefined)}>{t('Remove image')}</button>}
        </div>

        <section aria-label={t('Sign-in details')} className="form-card">
          <div className={row}><label htmlFor="entry-username" className={label}>{t('Username or email')}</label><div className="flex items-center gap-1"><Input id="entry-username" placeholder={t('you@example.com')} value={form.username} onChange={event => patch('username', event.target.value)} maxLength={1000} autoComplete="off" spellCheck={false} /><CopyButton compact value={form.username} label={t('username or email')} timeout={timeout} /></div></div>
          <div className="form-row flex items-center gap-3 px-4 py-2.5"><label htmlFor="entry-signin" className="flex-1 text-sm">{t('Sign in with')}</label>
            <VaultSelect id="entry-signin" label={t('Sign in with')} className="w-auto border-0 bg-transparent shadow-none" value={form.signIn?.provider ?? 'password'} disabled={vault.busy} onChange={value => patch('signIn', value === 'password' ? undefined : { provider: value as NonNullable<Entry['signIn']>['provider'], entryId: form.signIn?.entryId })} options={[{ value: 'password', label: 'Password' }, ...SIGN_IN_PROVIDERS.map(([value, title]) => ({ value, label: title }))]} />
          </div>
          {form.signIn && <div className="form-row flex items-center gap-3 px-4 py-2.5"><label htmlFor="entry-signin-account" className="flex-1 text-sm">{t('Account')}</label>
            <VaultSelect id="entry-signin-account" label={t('Account used to sign in')} className="w-auto max-w-[60%] border-0 bg-transparent shadow-none" value={form.signIn.entryId ?? 'none'} disabled={vault.busy} onChange={value => patch('signIn', { ...form.signIn!, entryId: value === 'none' ? undefined : value })} options={[{ value: 'none', label: 'Not linked' }, ...(vault.data?.entries ?? []).filter(other => other.id !== form.id && !other.signIn).map(other => ({ value: other.id, label: `${other.title}${other.username ? ` · ${other.username}` : ''}` }))]} />
          </div>}
          {!form.signIn &&           <div className={row}>
            <div className="flex items-center justify-between"><label htmlFor="entry-password" className={label}>{t('Password')}</label>
              <div className="-my-1 flex items-center gap-0.5">
                {passwordLocked
                  ? <Button type="button" variant="ghost" size="sm" className="h-7 rounded-full text-primary" onClick={unlockPassword}><PencilLine data-icon="inline-start" />{t('Change')}</Button>
                  : <Button type="button" variant="ghost" size="sm" className="h-7 rounded-full text-primary" onClick={() => setPassword(generatePassword())}><RefreshCw data-icon="inline-start" />{t('Generate')}</Button>}
                <Button type="button" variant="ghost" size="icon-sm" disabled={!form.password} aria-label={t('Copy password')} onClick={() => void copySecret(form.password, timeout)}><Copy /></Button>
              </div>
            </div>
            <PasswordInput id="entry-password" placeholder={t('Enter or generate one')} value={form.password} readOnly={passwordLocked} aria-describedby={passwordLocked ? 'entry-password-locked' : undefined} onChange={event => setPassword(event.target.value)} maxLength={4096} autoComplete="off" className="font-mono" />
            {passwordLocked
              ? <span id="entry-password-locked" className="flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" aria-hidden="true" />{t('Locked so it can\'t change by accident')}</span>
              : <div className="pt-1"><StrengthMeter password={form.password} /></div>}
            {!passwordLocked && passwordChanged && entry && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-sm" aria-live="polite"><span>{form.password ? t('The old password stays in the history.') : t('The password is empty.')}</span><Button type="button" variant="ghost" size="sm" onClick={restorePassword}><RotateCcw data-icon="inline-start" />{t('Undo')}</Button></div>}
          </div>}
          <div className={row}><label htmlFor="entry-url" className={label}>{t('Website')}</label><Input id="entry-url" type="text" inputMode="url" placeholder={t('github.com')} value={form.url} onChange={event => patch('url', event.target.value)} maxLength={2000} autoComplete="off" /></div>
        </section>

        <section aria-label={t('Two-factor sign-in')} className="form-card">
          <div className={row}>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="entry-totp" className={label}>{t('2FA setup key')}</label>
              <label className="-my-1 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-foreground hover:bg-secondary focus-within:ring-2 focus-within:ring-primary">
                <ScanQrCode className="size-3.5" aria-hidden="true" />{scanning ? t('Reading…') : t('Scan QR image')}
                <input type="file" accept="image/*" className="sr-only" disabled={scanning} onClick={event => { event.currentTarget.value = ''; releaseScan(); scanHold.current = vault.pauseLock(); event.currentTarget.addEventListener('cancel', releaseScan, { once: true }) }} onChange={event => { releaseScan(); const file = event.target.files?.[0]; if (file) void scan(file) }} />
              </label>
            </div>
            <Input id="entry-totp" placeholder={t('Paste the key, or a screenshot of the QR code')} value={form.totp ?? ''} onChange={event => patch('totp', event.target.value)} onPaste={event => { const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/')); if (file) { event.preventDefault(); void scan(file) } }} maxLength={2000} autoComplete="off" spellCheck={false} className="font-mono" />
            {form.totp?.trim() ? totpValid ? <TotpPreview setupKey={form.totp} /> : <span className="text-xs text-destructive">{t('Not a setup key yet. It uses letters A–Z and digits 2–7.')}</span>
              : <span className="text-xs leading-relaxed text-muted-foreground">{t('Optional. Vault then shows the 6-digit codes, so you need no extra authenticator app.')}</span>}
          </div>
        </section>

        <section aria-label={t('Organize')} className="form-card">
          <div className="form-row flex items-center gap-3 px-4 py-2.5"><label htmlFor="entry-category" className="flex-1 text-sm">{t('Category')}</label><VaultSelect id="entry-category" label={t('Category')} className="w-auto border-0 bg-transparent shadow-none" value={form.category} disabled={vault.busy} onChange={value => patch('category', value as Entry['category'])} options={CATEGORIES.filter((category, index) => index < 6 || category === form.category).map(category => ({ value: category, label: category }))} /></div>
          <label className="form-row flex cursor-pointer items-center gap-3 px-4 py-3"><Star className="size-4 text-muted-foreground" fill={form.favorite ? 'currentColor' : 'none'} /><span className="flex-1 text-sm">{t('Pin to the top')}</span><Switch checked={form.favorite} onCheckedChange={value => patch('favorite', value)} /></label>
          <div className={row}><label htmlFor="entry-tags" className={label}>{t('Tags')}</label><TagInput id="entry-tags" value={form.tags} suggestions={existingTags} disabled={vault.busy} onChange={tags => patch('tags', tags)} /></div>
        </section>

        <section aria-label={t('Notes')} className="form-card"><div className={row}><label htmlFor="entry-notes" className={label}>{t('Notes')}</label><Textarea id="entry-notes" placeholder={t('Security questions, recovery codes, anything else')} value={form.notes} onChange={event => patch('notes', event.target.value)} maxLength={20000} rows={3} /></div></section>

        {history.length > 0 && <details className="form-card px-4 py-3"><summary className="cursor-pointer text-sm font-medium"><History className="mr-2 inline size-4 align-text-bottom" aria-hidden="true" />{t('Password history (')}{history.length})</summary>
          <ul className="flex flex-col gap-3 pt-4">{history.map((item, index) => <li key={`${item.replacedAt}-${index}`} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex flex-col"><span aria-hidden="true">{'••••••••••'}</span><span className="text-muted-foreground">{t('Replaced')}{' '}{new Date(item.replacedAt).toLocaleString()}</span></span>
            <span className="flex items-center gap-1"><CopyButton compact password value={item.password} label={t('old password')} timeout={timeout} /><Button type="button" variant="ghost" size="sm" disabled={item.password === form.password} onClick={() => { setPassword(item.password); setPasswordLocked(false) }}>{t('Use again')}</Button></span>
          </li>)}</ul>
        </details>}

        {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm">{error}</p>}
        {confirmEmpty && entry && <div role="alert" className="rounded-2xl border border-destructive/50 p-4"><p className="mb-3 flex items-start gap-2 text-sm"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t('You removed the password of this login. Save it without a password?')}</p><div className="flex flex-wrap gap-2"><Button type="button" onClick={restorePassword}>{t('Restore password')}</Button><Button type="submit" variant="destructive" disabled={vault.busy}>{t('Save without password')}</Button></div></div>}

        {entry && <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs leading-relaxed text-muted-foreground" aria-live="polite">{unchanged ? t('Created {p0} · changed {p1}', { p0: new Date(entry.createdAt).toLocaleDateString(), p1: new Date(entry.modifiedAt).toLocaleDateString() }) : <>{t('Will save:')}{' '}<span className="font-medium text-foreground">{changes.join(', ')}</span></>}</p>
          <Button type="button" variant="ghost" className="rounded-full text-destructive hover:text-destructive" disabled={vault.busy} onClick={moveToTrash}><Trash2 data-icon="inline-start" />{t('Move to trash')}</Button>
        </div>}
      </div>
    </form>
  </DialogContent></Dialog>
}

function TotpPreview({ setupKey }: { setupKey: string }) {
  const totp = useTotp(setupKey)
  if (!totp) return null
  return <div className="mt-1 flex items-center gap-3 rounded-xl bg-secondary/60 px-3 py-2"><span className="font-mono text-xl tracking-[.12em]">{totp.grouped}</span><span className="flex-1 text-xs text-muted-foreground">{t('Works. Compare it with the website.')}</span><CountdownRing left={totp.left} period={totp.period} size={28} /></div>
}

/** Turns a picked image into a small square WebP (128 px) for the login's own icon. */
async function ownIcon(file: File): Promise<string> {
  if (file.size > 15_000_000) throw new Error('too big')
  const bitmap = await createImageBitmap(file)
  const size = 128, canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  const side = Math.min(bitmap.width, bitmap.height)
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  const url = canvas.toDataURL('image/webp', 0.85)
  return url.startsWith('data:image/webp') ? url : canvas.toDataURL('image/png')
}
