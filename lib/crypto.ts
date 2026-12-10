import { argon2id } from 'hash-wasm'
import { generateMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { z } from 'zod'
import { parseVaultData, stampVaultData, type VaultData } from './types'

/** Legacy (version 1) key derivation. Still read so older vaults and backups open and get upgraded. */
export const ITERATIONS = 600_000
/** Current (version 2) key derivation: Argon2id per RFC 9106's second recommended option. */
export const ARGON2 = { memory: 65_536, iterations: 3, parallelism: 4 } as const
/**
 * A PIN has far fewer possibilities than a password, so every guess costs more:
 * twice the memory and more passes. It still cannot make a 6-digit PIN as strong
 * as a good password against someone who copies the vault file; the app says so.
 */
export const ARGON2_PIN = { memory: 131_072, iterations: 4, parallelism: 4 } as const
export type UnlockMethod = 'password' | 'pin'
const ARGON2_FOR = { password: ARGON2, pin: ARGON2_PIN } as const

export type Kdf = 'Argon2id' | 'PBKDF2-SHA256'
export const CURRENT_KDF: Kdf = 'Argon2id'

const AAD = {
  1: new TextEncoder().encode('Vault:v1:PBKDF2-SHA256:600000:AES-256-GCM'),
  2: new TextEncoder().encode('Vault:v2:Argon2id:m=65536,t=3,p=4:AES-256-GCM'),
} as const

const base64 = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/)
const payload = {
  cipher: z.literal('AES-256-GCM'),
  salt: base64.length(24), iv: base64.length(16), ciphertext: base64.min(24).max(20_000_000),
}
// Every work factor is a fixed literal, so a hostile backup file can never request a weak or huge KDF.
const legacyEnvelope = z.object({
  format: z.literal('vault'), version: z.literal(1),
  kdf: z.literal('PBKDF2-SHA256'), iterations: z.literal(ITERATIONS),
  ...payload,
}).strict()
const argonEnvelope = z.object({
  format: z.literal('vault'), version: z.literal(2),
  kdf: z.literal('Argon2id'),
  memory: z.literal(ARGON2.memory), iterations: z.literal(ARGON2.iterations), parallelism: z.literal(ARGON2.parallelism),
  ...payload,
}).strict()
const decodesTo = (length: number) => (value: string) => { try { return fromBase64(value).length === length } catch { return false } }
const iv12 = base64.length(16).refine(decodesTo(12))
// A wrapped 256-bit key plus its 128-bit GCM tag is 48 bytes.
const wrapped48 = base64.length(64).refine(decodesTo(48))
const unlockSlot = z.discriminatedUnion('method', [
  z.object({ method: z.literal('password'), kdf: z.literal('Argon2id'), memory: z.literal(ARGON2.memory), iterations: z.literal(ARGON2.iterations), parallelism: z.literal(ARGON2.parallelism), salt: base64.length(24).refine(decodesTo(16)), iv: iv12, wrapped: wrapped48 }).strict(),
  z.object({ method: z.literal('pin'), kdf: z.literal('Argon2id'), memory: z.literal(ARGON2_PIN.memory), iterations: z.literal(ARGON2_PIN.iterations), parallelism: z.literal(ARGON2_PIN.parallelism), salt: base64.length(24).refine(decodesTo(16)), iv: iv12, wrapped: wrapped48 }).strict(),
])
const recoverySlot = z.object({ kdf: z.literal('HKDF-SHA256'), iv: iv12, wrapped: wrapped48 }).strict()
/**
 * Version 3: the vault is encrypted with a random key. That key is stored twice,
 * once locked by the master password or PIN and once (optionally) by a 24-word
 * recovery phrase, so either can open the vault and changing one keeps the other.
 */
const wrappedEnvelope = z.object({
  format: z.literal('vault'), version: z.literal(3), cipher: z.literal('AES-256-GCM'),
  keyId: base64.length(24).refine(decodesTo(16)),
  updatedAt: z.string().datetime(),
  unlock: unlockSlot,
  recovery: recoverySlot.nullable(),
  iv: iv12, ciphertext: base64.min(24).max(20_000_000),
}).strict()
export const envelopeSchema = z.discriminatedUnion('version', [legacyEnvelope, argonEnvelope, wrappedEnvelope])
export type Envelope = z.infer<typeof envelopeSchema>
export type WrappedEnvelope = z.infer<typeof wrappedEnvelope>
/** Everything in a version 3 envelope except the encrypted vault itself. */
export type KeyHeader = Omit<WrappedEnvelope, 'iv' | 'ciphertext'>

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}
export function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0))
}
export function newSalt(): string { return toBase64(crypto.getRandomValues(new Uint8Array(16))) }

/**
 * Remembers which KDF and salt produced each key, so a write always describes the key that
 * actually encrypted it. Keys restored from the Android Keystore are bound on their first
 * successful decrypt, which proves they belong to that envelope.
 */
type KeyParams = { kind: 'derived'; kdf: Kdf; salt: string } | { kind: 'wrapped'; header: KeyHeader }
const keyParams = new WeakMap<CryptoKey, KeyParams>()

/**
 * `extractable` is only enabled inside the native Android app, where the key must
 * be exported once to be wrapped by the hardware Keystore for remembered sessions.
 */
export async function deriveKey(password: string, salt: string, extractable = false, kdf: Kdf = CURRENT_KDF): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) throw new Error('Vault requires HTTPS or a secure local app environment for encryption.')
  if (password.length > 1024) throw new Error('Master passwords must not exceed 1024 characters.')
  const bytes = new TextEncoder().encode(password)
  try {
    const key = kdf === 'Argon2id' ? await deriveArgon2(bytes, salt, extractable) : await derivePbkdf2(bytes, salt, extractable)
    keyParams.set(key, { kind: 'derived', kdf, salt })
    return key
  } finally { bytes.fill(0) }
}

async function deriveArgon2(password: Uint8Array, salt: string, extractable: boolean) {
  const raw = await argon2id({
    password, salt: fromBase64(salt),
    memorySize: ARGON2.memory, iterations: ARGON2.iterations, parallelism: ARGON2.parallelism,
    hashLength: 32, outputType: 'binary',
  })
  try { return await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, extractable, ['encrypt', 'decrypt']) }
  finally { raw.fill(0) }
}

async function derivePbkdf2(password: Uint8Array, salt: string, extractable: boolean) {
  const material = await crypto.subtle.importKey('raw', password, 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations: ITERATIONS },
    material, { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt'],
  )
}

/** `header` writes with a changed password, PIN or recovery phrase before it is committed. */
export async function encryptVault(data: VaultData, key: CryptoKey, header?: KeyHeader): Promise<Envelope> {
  const bound = keyParams.get(key)
  const params: KeyParams | undefined = header ? { kind: 'wrapped', header } : bound
  if (!params) throw new Error('Unknown vault key. Lock and unlock your vault, then try again.')
  if (params.kind === 'wrapped') return encryptWrapped(data, key, params.header)
  const validated = stampVaultData(data)
  // GCM MUST get a fresh, cryptographically random 96-bit IV for every write.
  // The authentication tag protects the entire payload; AAD binds the format.
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(validated))
  const version = params.kdf === 'Argon2id' ? 2 : 1
  try {
    assertSize(plaintext)
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD[version], tagLength: 128 }, key, plaintext)
    const body = { cipher: 'AES-256-GCM' as const, salt: params.salt, iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) }
    return version === 2
      ? { format: 'vault', version: 2, kdf: 'Argon2id', ...ARGON2, ...body }
      : { format: 'vault', version: 1, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS, ...body }
  } finally { plaintext.fill(0) }
}

// Reserve room for the GCM tag and envelope. Never persist a vault that our
// unlock or backup parser would reject later, including multi-byte text.
function assertSize(plaintext: Uint8Array) {
  if (4 * Math.ceil((plaintext.byteLength + 16) / 3) + 2048 > 20_000_000) {
    throw new Error('Vault size limit reached. This change was not saved; your previous vault is intact. Reduce large notes or entries and try again.')
  }
}

export async function decryptVault(input: unknown, key: CryptoKey): Promise<VaultData> {
  const envelope = envelopeSchema.parse(input)
  if (envelope.version === 3) return decryptWrapped(envelope, key)
  if (fromBase64(envelope.salt).length !== 16 || fromBase64(envelope.iv).length !== 12) throw new Error('Invalid backup parameters.')
  let plaintext: ArrayBuffer
  try {
    plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: AAD[envelope.version], tagLength: 128 }, key, fromBase64(envelope.ciphertext))
  } catch { throw new Error('Incorrect master password, or the vault file is damaged.') }
  keyParams.set(key, { kind: 'derived', kdf: envelope.kdf, salt: envelope.salt })
  try { return parseVaultData(JSON.parse(new TextDecoder().decode(plaintext))) }
  finally { new Uint8Array(plaintext).fill(0) }
  // CryptoKeys are non-extractable on the web. JS strings/objects cannot be reliably zeroed;
  // locking drops references and unmounts every component containing plaintext.
}

export function parseBackup(text: string): Envelope {
  if (text.length > 20_000_000) throw new Error('Backup is too large (maximum 20 MB).')
  try { return envelopeSchema.parse(JSON.parse(text)) }
  catch { throw new Error('This is not a supported Vault encrypted backup.') }
}

// ---- Version 3: wrapped vault keys -------------------------------------------------------

const text = new TextEncoder()
const AES = { name: 'AES-GCM', length: 256 } as const
// Every slot names the vault it belongs to, so slots cannot be moved between vaults.
const aadData = (keyId: string) => text.encode(`Vault:v3:data:${keyId}`)
const aadUnlock = (method: UnlockMethod, keyId: string) => text.encode(`Vault:v3:unlock:${method}:${keyId}`)
const aadRecovery = (keyId: string) => text.encode(`Vault:v3:recovery:${keyId}`)

const headerOf = (envelope: WrappedEnvelope): KeyHeader => {
  const { iv: _iv, ciphertext: _ciphertext, ...header } = envelope
  return header
}

async function encryptWrapped(data: VaultData, key: CryptoKey, header: KeyHeader): Promise<WrappedEnvelope> {
  const plaintext = text.encode(JSON.stringify(stampVaultData(data)))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  try {
    assertSize(plaintext)
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aadData(header.keyId), tagLength: 128 }, key, plaintext)
    return wrappedEnvelope.parse({ ...header, iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) })
  } finally { plaintext.fill(0) }
}

async function decryptWrapped(envelope: WrappedEnvelope, key: CryptoKey): Promise<VaultData> {
  let plaintext: Uint8Array
  try {
    plaintext = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: aadData(envelope.keyId), tagLength: 128 }, key, fromBase64(envelope.ciphertext)))
  } catch { throw new Error('Incorrect master password, or the vault file is damaged.') }
  // A key restored from the Android Keystore learns its header here. A key that already has
  // one keeps it: adopting another device's header is an explicit step (see adoptHeader).
  if (!keyParams.has(key)) keyParams.set(key, { kind: 'wrapped', header: headerOf(envelope) })
  try { return parseVaultData(JSON.parse(new TextDecoder().decode(plaintext))) }
  finally { plaintext.fill(0) }
}

async function secretKey(secret: string, method: UnlockMethod, salt: string): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) throw new Error('Vault requires HTTPS or a secure local app environment for encryption.')
  if (secret.length > 1024) throw new Error('Master passwords must not exceed 1024 characters.')
  const bytes = text.encode(secret)
  const params = ARGON2_FOR[method]
  try {
    const raw = await argon2id({ password: bytes, salt: fromBase64(salt), memorySize: params.memory, iterations: params.iterations, parallelism: params.parallelism, hashLength: 32, outputType: 'binary' })
    try { return await crypto.subtle.importKey('raw', raw, AES, false, ['encrypt', 'decrypt']) }
    finally { raw.fill(0) }
  } finally { bytes.fill(0) }
}

async function wrap(key: CryptoKey, wrapping: CryptoKey, aad: Uint8Array) {
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  try { return { iv: toBase64(iv), wrapped: toBase64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, wrapping, raw))) } }
  finally { raw.fill(0) }
}

async function unwrap(slot: { iv: string; wrapped: string }, wrapping: CryptoKey, aad: Uint8Array): Promise<CryptoKey> {
  // The vault key stays extractable so a new password, PIN or recovery phrase can lock it again.
  const raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(slot.iv), additionalData: aad, tagLength: 128 }, wrapping, fromBase64(slot.wrapped)))
  try {
    if (raw.length !== 32) throw new Error('Invalid key.')
    return await crypto.subtle.importKey('raw', raw, AES, true, ['encrypt', 'decrypt'])
  } finally { raw.fill(0) }
}

async function unlockSlotFor(key: CryptoKey, keyId: string, secret: string, method: UnlockMethod): Promise<KeyHeader['unlock']> {
  const salt = newSalt()
  const sealed = await wrap(key, await secretKey(secret, method, salt), aadUnlock(method, keyId))
  return { method, kdf: 'Argon2id', ...ARGON2_FOR[method], salt, ...sealed } as KeyHeader['unlock']
}

async function recoverySlotFor(key: CryptoKey, keyId: string, phrase: string): Promise<NonNullable<KeyHeader['recovery']>> {
  return { kdf: 'HKDF-SHA256', ...await wrap(key, await recoveryKey(phrase), aadRecovery(keyId)) }
}

/** A new vault key, locked by the password or PIN and, if given, the recovery phrase. */
export async function createVaultKey(secret: string, method: UnlockMethod, phrase: string | null): Promise<CryptoKey> {
  const key = await crypto.subtle.generateKey(AES, true, ['encrypt', 'decrypt'])
  const keyId = toBase64(crypto.getRandomValues(new Uint8Array(16)))
  const header: KeyHeader = {
    format: 'vault', version: 3, cipher: 'AES-256-GCM', keyId, updatedAt: new Date().toISOString(),
    unlock: await unlockSlotFor(key, keyId, secret, method),
    recovery: phrase ? await recoverySlotFor(key, keyId, phrase) : null,
  }
  keyParams.set(key, { kind: 'wrapped', header })
  return key
}

export async function unlockWithSecret(envelope: WrappedEnvelope, secret: string): Promise<CryptoKey> {
  const checked = wrappedEnvelope.parse(envelope)
  const wrapping = await secretKey(secret, checked.unlock.method, checked.unlock.salt)
  let key: CryptoKey
  try { key = await unwrap(checked.unlock, wrapping, aadUnlock(checked.unlock.method, checked.keyId)) }
  catch { throw new Error(checked.unlock.method === 'pin' ? 'Incorrect PIN.' : 'Incorrect master password.') }
  keyParams.set(key, { kind: 'wrapped', header: headerOf(checked) })
  return key
}

export async function unlockWithPhrase(envelope: WrappedEnvelope, phrase: string): Promise<CryptoKey> {
  const checked = wrappedEnvelope.parse(envelope)
  if (!checked.recovery) throw new Error('This vault has no recovery phrase.')
  let key: CryptoKey
  try { key = await unwrap(checked.recovery, await recoveryKey(phrase), aadRecovery(checked.keyId)) }
  catch (error) { throw error instanceof RecoveryPhraseError ? error : new Error('This recovery phrase does not open this vault.') }
  keyParams.set(key, { kind: 'wrapped', header: headerOf(checked) })
  return key
}

function currentHeader(key: CryptoKey): KeyHeader {
  const params = keyParams.get(key)
  if (params?.kind !== 'wrapped') throw new Error('Unlock your vault first.')
  return params.header
}

/** The header after a new password or PIN. Nothing changes until it is written and adopted. */
export async function withNewSecret(key: CryptoKey, secret: string, method: UnlockMethod): Promise<KeyHeader> {
  const header = currentHeader(key)
  return { ...header, updatedAt: new Date().toISOString(), unlock: await unlockSlotFor(key, header.keyId, secret, method) }
}

/** The header with a new recovery phrase, or with recovery turned off for `null`. */
export async function withRecoveryPhrase(key: CryptoKey, phrase: string | null): Promise<KeyHeader> {
  const header = currentHeader(key)
  return { ...header, updatedAt: new Date().toISOString(), recovery: phrase ? await recoverySlotFor(key, header.keyId, phrase) : null }
}

/** Makes `header` the one later writes use, after it was committed or found newer elsewhere. */
export function adoptHeader(key: CryptoKey, header: KeyHeader) { keyParams.set(key, { kind: 'wrapped', header }) }
export function headerOfEnvelope(envelope: Envelope): KeyHeader | null { return envelope.version === 3 ? headerOf(envelope) : null }
export function unlockMethodOf(envelope: Envelope | undefined | null): UnlockMethod { return envelope?.version === 3 ? envelope.unlock.method : 'password' }
export function hasRecovery(envelope: Envelope | undefined | null) { return envelope?.version === 3 && envelope.recovery !== null }
/** Whether one key opens both envelopes, so a sync needs no password. */
export function sameVaultKey(a: Envelope, b: Envelope) {
  if (a.version === 3 || b.version === 3) return a.version === 3 && b.version === 3 && a.keyId === b.keyId
  return a.salt === b.salt && a.kdf === b.kdf
}

// ---- Recovery phrases --------------------------------------------------------------------

export class RecoveryPhraseError extends Error {}
export function makeRecoveryPhrase() { return generateMnemonic(wordlist, 256) }
export function normalizeRecoveryPhrase(input: string) {
  if (input.length > 512) throw new RecoveryPhraseError('That is too long for a recovery phrase.')
  const phrase = input.trim().toLowerCase().split(/\s+/).join(' ')
  const count = phrase ? phrase.split(' ').length : 0
  if (count !== 24) throw new RecoveryPhraseError(`A recovery phrase has 24 words. You entered ${count}.`)
  if (!validateMnemonic(phrase, wordlist)) throw new RecoveryPhraseError('One or more words are misspelled or out of order. Check each word against your copy.')
  return phrase
}
// 256 bits of random entropy need no slow KDF; HKDF only turns them into an AES key.
async function recoveryKey(phrase: string): Promise<CryptoKey> {
  const entropy = mnemonicToEntropy(normalizeRecoveryPhrase(phrase), wordlist)
  try {
    const material = await crypto.subtle.importKey('raw', entropy, 'HKDF', false, ['deriveKey'])
    return await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: text.encode('Vault:v3:recovery'), info: text.encode('AES-256-GCM key wrap') }, material, AES, false, ['encrypt', 'decrypt'])
  } finally { entropy.fill(0) }
}
