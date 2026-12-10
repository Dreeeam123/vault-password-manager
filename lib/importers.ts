import { normalizeUrl, type Entry } from './types'
import { parseTotp } from './totp'

/**
 * Reads password exports from other apps: CSV from Bitwarden, Chrome, Edge, Firefox,
 * Safari and Apple Passwords, 1Password, Proton Pass, LastPass, KeePassXC, Dashlane,
 * NordPass and most others, plus Bitwarden's unencrypted JSON. Everything happens in memory.
 */
export type ImportSource = 'Bitwarden' | 'Chrome or Edge' | 'Firefox' | 'Apple Passwords or Safari' | '1Password' | 'Proton Pass' | 'LastPass' | 'KeePassXC' | 'Dashlane' | 'NordPass' | 'CSV file'
export type ImportResult = { source: ImportSource; entries: Entry[]; duplicates: number; skipped: number; withCodes: number }

const MAX_ROWS = 10000

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const input = text.replace(/^﻿/, '')
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (quoted) {
      if (char === '"') { if (input[i + 1] === '"') { field += '"'; i++ } else quoted = false }
      else field += char
    } else if (char === '"' && field === '') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(cell => cell !== '')) rows.push(row)
      row = []
      if (rows.length > MAX_ROWS + 1) break
    } else field += char
  }
  row.push(field)
  if (row.some(cell => cell !== '')) rows.push(row)
  return rows
}

const ALIASES = {
  title: ['name', 'title', 'item name', 'account'],
  url: ['login_uri', 'url', 'website', 'web site', 'uri', 'urls', 'login url', 'hostname', 'origin_url'],
  username: ['login_username', 'username', 'user name', 'login', 'user', 'email', 'login name'],
  password: ['login_password', 'password', 'pass'],
  totp: ['login_totp', 'totp', 'otpauth', 'otp', 'otpsecret', 'otp secret', 'one-time password', 'otp auth', 'twofactorsecret'],
  notes: ['notes', 'note', 'extra', 'comments', 'comment'],
  folder: ['folder', 'grouping', 'group', 'vault', 'category'],
  tags: ['tags'],
  favorite: ['favorite', 'fav', 'favourite'],
  type: ['type'],
} as const
type Column = keyof typeof ALIASES

function detectSource(headers: string[]): ImportSource {
  const has = (...names: string[]) => names.every(name => headers.includes(name))
  if (has('login_uri', 'login_username', 'login_password')) return 'Bitwarden'
  if (has('httprealm', 'formactionorigin')) return 'Firefox'
  if (has('otpauth') && has('title', 'url', 'username', 'password') && headers.length <= 6) return 'Apple Passwords or Safari'
  if (has('otpauth') || has('archived')) return '1Password'
  if (has('createtime', 'modifytime') || has('vault', 'email', 'totp')) return 'Proton Pass'
  if (has('grouping', 'extra')) return 'LastPass'
  if (has('group', 'title', 'username', 'password', 'url')) return 'KeePassXC'
  if (has('username2') || has('otpsecret')) return 'Dashlane'
  if (has('additional_urls') || has('cardholdername')) return 'NordPass'
  if (has('name', 'url', 'username', 'password', 'note')) return 'Chrome or Edge'
  return 'CSV file'
}

const clip = (text: string | undefined, max: number) => (text ?? '').trim().slice(0, max)
const truthy = (value: string | undefined) => /^(1|true|yes|y|x)$/i.test((value ?? '').trim())
const LOGIN_TYPES = /^(|login|logins|password|passwords|website|web site|item)$/i

function hostOf(url: string) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

/** One tag from a folder path like "Work/Accounts", without characters tags cannot hold. */
function folderTag(folder: string | undefined) {
  const last = (folder ?? '').split(/[\\/]/).map(part => part.trim()).filter(Boolean).at(-1) ?? ''
  return /^(no folder|none|unfiled|personal|default|my vault|\(none\))$/i.test(last) ? '' : last.slice(0, 60)
}

type Raw = { title?: string; url?: string; username?: string; password?: string; totp?: string; notes?: string; folder?: string; tags?: string; favorite?: string }

function toEntry(raw: Raw, now: string): Entry | null {
  const url = normalizeUrl(clip(raw.url?.split(/[\s,|]+(?=https?:\/\/)/)[0], 2000))
  const safeUrl = !url || /^https?:\/\//i.test(url) ? url : ''
  const username = clip(raw.username, 1000)
  const password = clip(raw.password, 4096)
  if (!username && !password) return null
  const title = clip(raw.title, 200) || hostOf(safeUrl) || username.split('@')[0] || 'Imported login'
  const totpRaw = clip(raw.totp, 2000)
  const totp = totpRaw && parseTotp(totpRaw) ? totpRaw : undefined
  const notes = [clip(raw.notes, 20000), safeUrl !== url && url ? `Website: ${url}` : '', totpRaw && !totp ? `2FA: ${totpRaw}` : ''].filter(Boolean).join('\n').slice(0, 20000)
  const tags = [...new Set([folderTag(raw.folder), ...(raw.tags ?? '').split(/[,;]/).map(tag => tag.trim().slice(0, 60))].filter(Boolean))].slice(0, 20)
  return { id: crypto.randomUUID(), title, username, password, url: safeUrl, notes, category: 'Personal', tags, favorite: truthy(raw.favorite), createdAt: now, modifiedAt: now, passwordChangedAt: now, ...(totp ? { totp } : {}) }
}

function fromCsv(text: string): { source: ImportSource; raws: Raw[]; skipped: number } {
  const rows = parseCsv(text)
  if (rows.length < 2) throw new Error('This file has no logins in it.')
  const headers = rows[0].map(cell => cell.trim().toLowerCase())
  const index = {} as Record<Column, number>
  for (const column of Object.keys(ALIASES) as Column[]) index[column] = (ALIASES[column] as readonly string[]).map(name => headers.indexOf(name)).find(i => i >= 0) ?? -1
  // Dashlane and Proton Pass have both email and username; prefer the username column when filled.
  const email = headers.indexOf('email')
  if (index.password < 0) throw new Error('No password column found. Export a CSV of your passwords from the other app.')
  let skipped = 0
  const raws: Raw[] = []
  for (const row of rows.slice(1, MAX_ROWS + 1)) {
    const cell = (column: Column) => index[column] >= 0 ? row[index[column]] : undefined
    if (index.type >= 0 && !LOGIN_TYPES.test(cell('type')?.trim() ?? '')) { skipped++; continue }
    raws.push({ title: cell('title'), url: cell('url'), username: cell('username') || (email >= 0 ? row[email] : undefined), password: cell('password'), totp: cell('totp'), notes: cell('notes'), folder: cell('folder'), tags: cell('tags'), favorite: cell('favorite') })
  }
  return { source: detectSource(headers), raws, skipped }
}

type BitwardenJson = { encrypted?: boolean; folders?: { id: string; name: string }[]; items?: { type: number; name?: string; notes?: string | null; favorite?: boolean; folderId?: string | null; login?: { username?: string | null; password?: string | null; totp?: string | null; uris?: { uri?: string | null }[] | null } }[] }

function fromBitwardenJson(data: BitwardenJson): { source: ImportSource; raws: Raw[]; skipped: number } {
  if (data.encrypted) throw new Error('This Bitwarden export is encrypted. In Bitwarden choose Export vault, then the format “.json” or “.csv” without a password.')
  if (!Array.isArray(data.items)) throw new Error('This JSON file is not a Bitwarden export.')
  const folders = new Map((data.folders ?? []).map(folder => [folder.id, folder.name]))
  let skipped = 0
  const raws: Raw[] = []
  for (const item of data.items.slice(0, MAX_ROWS)) {
    if (item.type !== 1 || !item.login) { skipped++; continue }
    raws.push({ title: item.name, url: item.login.uris?.[0]?.uri ?? '', username: item.login.username ?? '', password: item.login.password ?? '', totp: item.login.totp ?? '', notes: item.notes ?? '', folder: item.folderId ? folders.get(item.folderId) : '', favorite: item.favorite ? 'true' : '' })
  }
  return { source: 'Bitwarden', raws, skipped }
}

export function readImport(text: string, existing: Entry[], now = new Date().toISOString()): ImportResult {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('This file is empty.')
  let parsed: { source: ImportSource; raws: Raw[]; skipped: number }
  if (trimmed.startsWith('{')) {
    let json: unknown
    try { json = JSON.parse(trimmed) } catch { throw new Error('This JSON file could not be read.') }
    if (json && typeof json === 'object' && 'envelope' in json) throw new Error('This is a Vault backup. Use “Restore a backup” instead.')
    parsed = fromBitwardenJson(json as BitwardenJson)
  } else parsed = fromCsv(trimmed)
  const seen = new Set(existing.map(entry => `${entry.title.toLowerCase()}\u0000${entry.username}\u0000${entry.password}`))
  const entries: Entry[] = []
  let duplicates = 0, skipped = parsed.skipped
  for (const raw of parsed.raws) {
    const entry = toEntry(raw, now)
    if (!entry) { skipped++; continue }
    const key = `${entry.title.toLowerCase()}\u0000${entry.username}\u0000${entry.password}`
    if (seen.has(key)) { duplicates++; continue }
    seen.add(key)
    entries.push(entry)
  }
  if (existing.length + entries.length > 10000) throw new Error('Vault holds up to 10,000 logins. Split the file or remove some logins first.')
  return { source: parsed.source, entries, duplicates, skipped, withCodes: entries.filter(entry => entry.totp).length }
}
