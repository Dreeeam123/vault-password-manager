import { wordlist as bip39Words } from '@scure/bip39/wordlists/english.js'
export const CHARACTER_SETS = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789', symbols: '!@#$%^&*()-_=+[]{}:;,.?',
}
export type GeneratorOptions = { length: number; uppercase: boolean; lowercase: boolean; numbers: boolean; symbols: boolean }
export const DEFAULT_GENERATOR: GeneratorOptions = { length: 20, uppercase: true, lowercase: true, numbers: true, symbols: true }

// Rejection sampling avoids modulo bias. All randomness comes from Web Crypto.
export function randomIndex(limit: number): number {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 65536) throw new Error('Invalid random range.')
  const cutoff = Math.floor(0x1_0000_0000 / limit) * limit
  const value = new Uint32Array(1)
  do { crypto.getRandomValues(value) } while (value[0] >= cutoff)
  return value[0] % limit
}
export function generatePassword(options: GeneratorOptions = DEFAULT_GENERATOR): string {
  if (!Number.isInteger(options.length) || options.length < 8 || options.length > 128) throw new Error('Choose a length between 8 and 128.')
  const groups = (Object.keys(CHARACTER_SETS) as (keyof typeof CHARACTER_SETS)[]).filter(key => options[key]).map(key => CHARACTER_SETS[key])
  if (!groups.length) throw new Error('Select at least one character type.')
  const pool = groups.join('')
  // Reject samples missing a required class instead of introducing shuffle bias.
  for (;;) {
    const password = Array.from({ length: options.length }, () => pool[randomIndex(pool.length)]).join('')
    if (groups.every(group => [...password].some(char => group.includes(char)))) return password
  }
}
// The 2048-word BIP39 English list: 11 bits per word, short common words, already bundled for recovery phrases.
const WORDS = bip39Words
export function generatePassphrase(count = 10): string {
  if (!Number.isInteger(count) || count < 6 || count > 16) throw new Error('Choose 6–16 words.')
  return Array.from({ length: count }, () => WORDS[randomIndex(WORDS.length)]).join('-')
}
export const passphraseBits = (count: number) => Math.floor(Math.log2(WORDS.length) * count)

export function masterPasswordProblem(password: string): string | null {
  if (password.length < 12) return 'Use at least 12 characters for your master password.'
  if (password.length > 1024) return 'Use at most 1024 characters for your master password.'
  if (passwordStrength(password).score < 3) return 'This master password is too easy to guess. Avoid common words, repeats and patterns, or use a passphrase from the generator.'
  return null
}

/** PINs are 6 to 12 digits and must not be a pattern someone would try first. */
export function pinProblem(pin: string): string | null {
  if (!/^\d+$/.test(pin)) return 'A PIN uses digits only.'
  if (pin.length < 6) return 'Use at least 6 digits.'
  if (pin.length > 12) return 'Use at most 12 digits.'
  const digits = [...pin].map(Number)
  const steps = new Set(digits.slice(1).map((digit, i) => (digit - digits[i] + 10) % 10))
  if (steps.size === 1 && (steps.has(0) || steps.has(1) || steps.has(9))) return 'Avoid repeated or counting digits like 111111 or 123456.'
  for (const size of [1, 2, 3]) if (pin.length % size === 0 && pin === pin.slice(0, size).repeat(pin.length / size)) return 'Avoid repeating patterns like 121212 or 123123.'
  if (/^(19|20)\d{2}$/.test(pin.slice(-4)) && pin.length <= 8) return 'Avoid dates like birthdays.'
  return null
}

export function passwordStrength(password: string): { score: number; label: string } {
  if (!password) return { score: 0, label: 'Not set' }
  const unique = new Set(password.toLowerCase()).size
  const common = /password|qwerty|123456|letmein|welcome|admin|abc123/i.test(password)
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter(re => re.test(password)).length
  let score = password.length >= 20 && unique >= 10 ? 4 : password.length >= 14 && classes >= 3 && unique >= 8 ? 4 : password.length >= 12 && unique >= 7 ? 3 : password.length >= 10 && classes >= 2 ? 2 : 1
  if (common || unique < 5 || /(.)\1{4}/.test(password)) score = 1
  return { score, label: ['', 'Weak', 'Fair', 'Good', 'Strong'][score] }
}
