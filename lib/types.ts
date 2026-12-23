import { t } from './i18n'
import { z } from 'zod'

export const SIGN_IN_PROVIDERS = [['google', 'Google'], ['apple', 'Apple'], ['microsoft', 'Microsoft'], ['facebook', 'Facebook'], ['github', 'GitHub']] as const
export const CATEGORIES = ['Personal', 'Work', 'Finance', 'Social', 'Shopping', 'Other', 'Snapchat', 'Discord', 'Instagram', 'TikTok', 'WhatsApp', 'Telegram', 'YouTube', 'Spotify'] as const
export const entrySchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  username: z.string().max(1000),
  password: z.string().max(4096),
  url: z.string().max(2000).refine(value => !value || /^https?:\/\//i.test(value), 'Enter a web address like github.com.'),
  notes: z.string().max(20000),
  category: z.enum(CATEGORIES),
  icon: z.string().regex(/^[a-z0-9_-]{1,100}$/).optional(),
  // 2FA setup key or otpauth:// link. Older vaults have none.
  totp: z.string().max(2000).optional(),
  tags: z.array(z.string().max(60)).max(20),
  favorite: z.boolean(),
  createdAt: z.string().datetime(),
  modifiedAt: z.string().datetime(),
  passwordChangedAt: z.string().datetime(),
  // "Sign in with Google/Apple/…" instead of a password; entryId points at the account's own login.
  signIn: z.object({ provider: z.enum(['google', 'apple', 'microsoft', 'facebook', 'github']), entryId: z.string().uuid().optional() }).optional(),
  // The owner's own picture for this login: a small image, encrypted with the vault like everything else.
  customIcon: z.string().max(60000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).optional(),
  passwordHistory: z.array(z.object({ password: z.string().max(4096), replacedAt: z.string().datetime() })).max(10).optional(),
})
/**
 * People type "github.com" or "www.github.com/login"; save that as an https:// address.
 * Anything with another scheme (ftp:, javascript:) is left alone so the schema rejects it.
 */
export function normalizeUrl(input: string): string {
  const value = input.trim()
  if (!value || /^https?:\/\//i.test(value)) return value
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^:/]+:\d+(\/|$)/.test(value)) return value
  if (/^(\/\/)?[^\s/]+\.[^\s/]+/.test(value) || /^localhost(:\d+)?(\/|$)/i.test(value)) return `https://${value.replace(/^\/\//, '')}`
  return value
}
export const PASSWORD_HISTORY_LIMIT = 10
/** Keeps the replaced password so an accidental change can always be undone. Newest first. */
export function withPasswordHistory(previous: Entry | undefined, next: Entry, now: string): Entry {
  if (!previous?.password || previous.password === next.password) return next
  const history = [{ password: previous.password, replacedAt: now }, ...(previous.passwordHistory ?? []).filter(item => item.password !== next.password)]
  return { ...next, passwordHistory: history.slice(0, PASSWORD_HISTORY_LIMIT) }
}
/** An unfinished login (new or being edited). Looser than entrySchema: the title may still be empty. */
export const draftSchema = z.object({
  isNew: z.boolean(),
  entry: z.object({
    id: z.string().uuid(), title: z.string().max(200), username: z.string().max(1000), password: z.string().max(4096),
    url: z.string().max(2000), notes: z.string().max(20000), category: z.enum(CATEGORIES),
    icon: z.string().regex(/^[a-z0-9_-]{1,100}$/).optional(), totp: z.string().max(2000).optional(),
    tags: z.array(z.string().max(60)).max(20), favorite: z.boolean(),
  }).passthrough(),
})
export type Draft = z.infer<typeof draftSchema>
export const APPEARANCES = ['classic', 'glass', 'gradient', 'midnight', 'forest', 'rose', 'mono', 'ocean', 'amber', 'paper', 'terminal', 'soft'] as const
export const CODE_LAYOUTS = ['list', 'cards', 'wallet'] as const
export const AUTO_LOCK_OPTIONS = [1, 5, 15, 0] as const
export const CLIPBOARD_OPTIONS = [15, 30, 60] as const
export const LOCK_ON_LEAVE_OPTIONS = ['immediately', 'auto-lock', 'never'] as const
// 0 means "never" for both timers. Older vaults only contain 1/5/15 and 15/30/60.
export const settingsSchema = z.object({
  autoLock: z.union([z.literal(1), z.literal(5), z.literal(15), z.literal(0)]),
  // 0 meant "never clear" before 1.6; older vaults are upgraded to the longest timer.
  clipboardTimeout: z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(0).transform(() => 60 as const)]),
  lockOnLeave: z.enum(LOCK_ON_LEAVE_OPTIONS).default('immediately'),
  theme: z.enum(['dark', 'light', 'system']),
  appearance: z.enum(APPEARANCES).default('classic'),
  lastBackupAt: z.string().datetime().nullable().default(null),
  codes: z.object({ layout: z.enum(CODE_LAYOUTS), color: z.enum(['brand', 'graphite']), hidden: z.boolean() }).default({ layout: 'cards', color: 'brand', hidden: false }),
  // Opt-in, chosen during setup or in Settings. Off unless the user turns it on.
  leakCheck: z.boolean().default(false),
  // Haptic feedback on Android and iOS. Older vaults have no setting and keep it on.
  haptics: z.boolean().default(true),
  // How firm it feels while on. A separate field, so betas that know only `haptics` still open the vault.
  hapticStrength: z.enum(['subtle', 'strong']).default('subtle'),
  // "Same password" warnings the owner chose to ignore: entry id + when its password last changed, so a new password warns again.
  acceptedReuse: z.array(z.string().max(120)).max(10000).default([]),
  // Backup reminder: hidden until this time, or switched off for good.
  backupSnoozedUntil: z.string().datetime().nullable().default(null),
  backupReminderOff: z.boolean().default(false),
  // Service icons: the original logo on a light tint of the brand colour, or the old white logo on the solid brand colour.
  iconStyle: z.enum(['original', 'brand']).default('original'),
})
/**
 * Bumped whenever a release adds data an older release would drop (1.5.0: 2FA keys, code layouts; 3: sign-in links, own icons).
 * An app never opens data with a higher revision: zod would silently strip the fields it does not
 * know, and the next save would delete them on every device.
 */
export const DATA_REVISION = 4
export class NewerVaultError extends Error {
  constructor() { super('This vault was saved by a newer version of Vault. Update Vault on this device to open it. Nothing was changed.') }
}
export const vaultSchema = z.object({
  version: z.literal(1),
  revision: z.number().int().positive().max(DATA_REVISION).optional(),
  entries: z.array(entrySchema).max(10000).refine(entries => new Set(entries.map(e => e.id)).size === entries.length, 'Duplicate entry IDs.'),
  settings: settingsSchema,
  // Deleted logins stay recoverable for 30 days. Older vaults have no trash yet.
  trash: z.array(entrySchema.extend({ deletedAt: z.string().datetime() })).max(10000).default([]),
  // A login being typed when the vault locked; encrypted with everything else, restored on the next unlock.
  draft: draftSchema.nullable().default(null),
  // Permanently deleted IDs, so sync does not bring them back from another device.
  deleted: z.array(z.object({ id: z.string().uuid(), at: z.string().datetime() })).max(20000).default([]),
})
/** Parses decrypted or imported vault data, refusing data from a newer release. */
export function parseVaultData(value: unknown): VaultData {
  const revision = value && typeof value === 'object' ? (value as { revision?: unknown }).revision : undefined
  if (typeof revision === 'number' && revision > DATA_REVISION) throw new NewerVaultError()
  // The revision only matters on disk; in memory the data always belongs to this release.
  const { revision: _revision, ...data } = vaultSchema.parse(value)
  return data
}
/** What gets encrypted or exported: validated, and marked with this release's revision. */
export const stampVaultData = (data: VaultData): VaultData => ({ ...vaultSchema.parse(data), revision: DATA_REVISION })
export type Entry = z.infer<typeof entrySchema>
export type TrashedEntry = Entry & { deletedAt: string }
export type Settings = z.infer<typeof settingsSchema>
export type VaultData = z.infer<typeof vaultSchema>
export type Tab = 'vault' | 'codes' | 'generator' | 'health' | 'settings'
export type CodeLayout = (typeof CODE_LAYOUTS)[number]
export type Appearance = Settings['appearance']
export const DEFAULT_SETTINGS: Settings = { autoLock: 5, clipboardTimeout: 30, lockOnLeave: 'immediately', theme: 'dark', appearance: 'mono', lastBackupAt: null, codes: { layout: 'cards', color: 'brand', hidden: false }, leakCheck: false, haptics: true, hapticStrength: 'subtle', acceptedReuse: [], backupSnoozedUntil: null, backupReminderOff: false, iconStyle: 'original' }
export function allTags(entries: Entry[]): string[] {
  const seen = new Map<string, string>()
  for (const entry of entries) for (const tag of entry.tags) { const key = tag.toLocaleLowerCase(); if (!seen.has(key)) seen.set(key, tag) }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}
/** The key that marks one login's current password as knowingly shared. */
export const reuseKey = (entry: Pick<Entry, 'id' | 'passwordChangedAt'>) => `${entry.id}:${entry.passwordChangedAt}`
export function backupIsStale(data: VaultData, now = Date.now()) {
  if (!data.entries.length || data.settings.backupReminderOff) return false
  if (data.settings.backupSnoozedUntil && Date.parse(data.settings.backupSnoozedUntil) > now) return false
  const last = data.settings.lastBackupAt
  return !last || data.entries.some(entry => entry.modifiedAt > last)
}
export const emptyVault = (): VaultData => ({ version: 1, entries: [], settings: { ...DEFAULT_SETTINGS }, trash: [], deleted: [], draft: null })
// Error texts are English keys; they are translated where they are shown.
export const messageOf = (error: unknown) => t(error instanceof Error ? error.message : 'Something went wrong. Your saved vault has not been changed.')
