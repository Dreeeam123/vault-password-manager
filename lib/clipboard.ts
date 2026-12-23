import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Clipboard } from '@capacitor/clipboard'
import { hapticCopy } from './native'

const SecureClipboard = registerPlugin<{ write(options: { text: string; clearAfter?: number }): Promise<void> }>('SecureClipboard')

/** `clearAfter` (seconds): Android clears the clip itself, even while Vault is in the background. */
async function writeClipboard(value: string, clearAfter = 0) {
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SecureClipboard')) await SecureClipboard.write({ text: value, clearAfter })
  else if (Capacitor.isNativePlatform()) await Clipboard.write({ string: value, label: 'Vault' })
  else await navigator.clipboard.writeText(value)
}

let timer: ReturnType<typeof setTimeout> | undefined
let pending = false
let deadline = Infinity
let generation = 0
let operations: Promise<unknown> = Promise.resolve()
function ordered<T>(operation: () => Promise<T>): Promise<T> {
  const next = operations.then(operation, operation)
  operations = next.catch(() => undefined)
  return next
}
export function clearClipboard() {
  generation++
  clearTimeout(timer)
  return ordered(async () => {
    if (!pending) return
    try { await writeClipboard(''); pending = false; deadline = Infinity }
    catch {
      // Background clipboard access is restricted; retry on focus/resume.
      deadline = 0
      toast.warning(t('Clipboard clearing was blocked. Please clear it manually.'))
    }
  })
}
/** `what` names the secret in the toast ("Password copied"); without it the toast is generic. */
export function copySecret(value: string, seconds = 30, what?: string) {
  const current = ++generation
  return ordered(async () => {
    if (current !== generation) return false
    try {
      await writeClipboard(value, seconds)
      clearTimeout(timer)
      // Disabling the timer must NOT disable cleanup when the vault locks.
      pending = true
      deadline = seconds > 0 ? Date.now() + seconds * 1000 : Infinity
      if (current !== generation) return false
      if (seconds > 0) timer = setTimeout(() => { void clearClipboard() }, seconds * 1000)
      void hapticCopy()
      const clears = seconds > 0 ? t('Clipboard clears in {seconds} seconds.', { seconds }) : t('Clipboard clears when you lock the vault.')
      if (what) toast.success(`${what} copied`, { description: clears })
      else toast.success(seconds > 0 ? t('Copied. Clipboard clear scheduled in {seconds} seconds.', { seconds }) : t('Copied. Clipboard will be cleared when you lock the vault.'))
      return true
    } catch {
      toast.error(t('Clipboard access was blocked. Select the field and copy it manually.'))
      return false
    }
  })
}
/**
 * Locking clears copied secrets. When the lock comes from leaving the app (to paste somewhere else),
 * a running timer is kept instead: the clip still disappears after the chosen seconds, not later.
 */
export function clearClipboardOnLock(leaving = false) {
  if (leaving && pending && Number.isFinite(deadline) && Date.now() < deadline) return
  void clearClipboard()
}
export function retryClipboardClear() { if (pending && Date.now() >= deadline) void clearClipboard() }
