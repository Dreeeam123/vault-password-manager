import { z } from 'zod'
import { envelopeSchema, parseBackup, type Envelope } from './crypto'
import { NewerVaultError, parseVaultData, stampVaultData, vaultSchema, type VaultData } from './types'

export type ExportMode = 'encrypted' | 'unprotected' | 'text' | 'csv'
const plainBackupSchema = z.object({
  format: z.literal('vault-unprotected'),
  // 2 since 1.5.0, so 1.4 and older refuse these files instead of dropping 2FA keys on restore.
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: z.string().datetime(),
  data: z.unknown(),
}).strict()
export type ImportBackup = { protection: 'password'; envelope: Envelope } | { protection: 'none'; data: VaultData }

export function parseImportBackup(text: string): ImportBackup {
  if (new TextEncoder().encode(text).byteLength > 20_000_000) throw new Error('Backup is too large (maximum 20 MB).')
  if (text.startsWith('VAULT TEXT EXPORT')) throw new Error('Text exports are read-only and cannot be imported. Choose a .vault backup instead.')
  try {
    const value: unknown = JSON.parse(text)
    if (envelopeSchema.safeParse(value).success) return { protection: 'password', envelope: parseBackup(text) }
    const plain = plainBackupSchema.parse(value)
    return { protection: 'none', data: parseVaultData(plain.data) }
  } catch (error) {
    if (error instanceof NewerVaultError) throw error
    throw new Error('This is not a supported Vault backup. Choose an encrypted or unprotected .vault file, not a text export.') }
}

export function serializeUnprotectedBackup(data: VaultData): string {
  const text = JSON.stringify(plainBackupSchema.parse({ format: 'vault-unprotected', version: 2, exportedAt: new Date().toISOString(), data: stampVaultData(data) }))
  if (new TextEncoder().encode(text).byteLength > 20_000_000) throw new Error('Backup is too large (maximum 20 MB).')
  return text
}

export function serializeTextExport(input: VaultData): string {
  const data = vaultSchema.parse(input)
  const lines = ['VAULT TEXT EXPORT — NOT IMPORTABLE', 'UNENCRYPTED: anyone with this file can read every password.', `Exported: ${new Date().toISOString()}`, `Entries: ${data.entries.length}`, '']
  for (const entry of data.entries) {
    lines.push('────────────────────────', `Title: ${entry.title}`, `Username: ${entry.username}`, `Password: ${entry.password}`, `Website: ${entry.url}`, `Category: ${entry.category}`, `Tags: ${entry.tags.join(', ')}`, `Favorite: ${entry.favorite ? 'Yes' : 'No'}`, `Created: ${entry.createdAt}`, `Modified: ${entry.modifiedAt}`, `Password changed: ${entry.passwordChangedAt}`, ...(entry.passwordHistory ?? []).map(item => `Previous password (replaced ${item.replacedAt}): ${item.password}`), `Notes:\n${entry.notes}`, '')
  }
  return lines.join('\n')
}

/** A CSV other password managers read: the Bitwarden layout, which Proton Pass, 1Password, KeePassXC and Vault itself import. */
export const CSV_HEADER = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp'
export function serializeCsvExport(input: VaultData): string {
  const data = vaultSchema.parse(input)
  // Every cell quoted and nothing rewritten: a password must come back exactly as it was. The app tells
  // people to open the file with a password manager, not a spreadsheet, which could run cells as formulas.
  const cell = (value: string) => `"${value.replaceAll('"', '""')}"`
  const rows = data.entries.map(entry => [entry.tags[0] ?? '', entry.favorite ? '1' : '', 'login', entry.title, entry.notes, '', '0', entry.url, entry.username, entry.password, entry.totp ?? ''].map(cell).join(','))
  return [CSV_HEADER, ...rows].join('\r\n') + '\r\n'
}
