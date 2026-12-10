/**
 * Time-based one-time codes (RFC 6238), as shown by authenticator apps.
 * Accepts the setup key on its own ("JBSW Y3DP …") or a full otpauth:// link from a QR code.
 */
export type TotpConfig = { secret: Uint8Array; digits: 6 | 7 | 8; period: number; algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512' }

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function decodeBase32(input: string): Uint8Array | null {
  const clean = input.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '')
  if (!clean || /[^A-Z2-7]/.test(clean)) return null
  const bytes: number[] = []
  let buffer = 0, bits = 0
  for (const char of clean) {
    buffer = (buffer << 5) | BASE32.indexOf(char)
    bits += 5
    if (bits >= 8) { bits -= 8; bytes.push((buffer >> bits) & 0xff) }
  }
  return bytes.length >= 10 ? new Uint8Array(bytes) : null
}

export function parseTotp(input: string | undefined): TotpConfig | null {
  const value = input?.trim()
  if (!value) return null
  if (/^otpauth:\/\//i.test(value)) {
    let url: URL
    try { url = new URL(value) } catch { return null }
    if (url.hostname.toLowerCase() !== 'totp') return null
    const secret = decodeBase32(url.searchParams.get('secret') ?? '')
    if (!secret) return null
    const digits = Number(url.searchParams.get('digits') ?? 6)
    const period = Number(url.searchParams.get('period') ?? 30)
    const algorithm = (url.searchParams.get('algorithm') ?? 'SHA1').toUpperCase().replace('SHA', 'SHA-')
    if (![6, 7, 8].includes(digits) || !Number.isInteger(period) || period < 10 || period > 300) return null
    if (!['SHA-1', 'SHA-256', 'SHA-512'].includes(algorithm)) return null
    return { secret, digits: digits as TotpConfig['digits'], period, algorithm: algorithm as TotpConfig['algorithm'] }
  }
  const secret = decodeBase32(value)
  return secret ? { secret, digits: 6, period: 30, algorithm: 'SHA-1' } : null
}

export async function totpCode(config: TotpConfig, now = Date.now()): Promise<string> {
  const counter = Math.floor(now / 1000 / config.period)
  const message = new ArrayBuffer(8)
  const view = new DataView(message)
  view.setUint32(0, Math.floor(counter / 2 ** 32))
  view.setUint32(4, counter >>> 0)
  const key = await crypto.subtle.importKey('raw', config.secret as BufferSource, { name: 'HMAC', hash: config.algorithm }, false, ['sign'])
  const hash = new Uint8Array(await crypto.subtle.sign('HMAC', key, message))
  const offset = hash[hash.length - 1] & 0x0f
  const binary = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3]
  return String(binary % 10 ** config.digits).padStart(config.digits, '0')
}

/** The code that follows the current one, valid from the start of the next period. */
export const nextTotpCode = (config: TotpConfig, now = Date.now()) => totpCode(config, (Math.floor(now / 1000 / config.period) + 1) * config.period * 1000)

/** Seconds until the code changes. */
export const secondsLeft = (period: number, now = Date.now()) => period - Math.floor(now / 1000) % period

/** "902554" reads as "902 554". */
export const groupCode = (code: string) => code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code
