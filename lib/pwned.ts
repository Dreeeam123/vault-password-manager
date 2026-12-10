/**
 * Optional leak check against Have I Been Pwned's Pwned Passwords range API (k-anonymity).
 * Only the first 5 hex characters of a password's SHA-1 leave the device; the comparison with
 * the returned suffixes happens here. Padding hides how many suffixes matched. Never runs on its
 * own: only when the user turned it on and tapped Check.
 */
export const PWNED_HOST = 'https://api.pwnedpasswords.com'

async function sha1Hex(text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
}

/** How often a password appears in known breaches, from one range response. */
export function countInRange(body: string, suffix: string) {
  for (const line of body.split('\n')) {
    const [hash, count] = line.trim().split(':')
    if (hash === suffix) return Number(count) || 0
  }
  return 0
}

export async function pwnedCount(password: string, fetcher: typeof fetch = fetch): Promise<number> {
  const hash = await sha1Hex(password)
  const prefix = hash.slice(0, 5), suffix = hash.slice(5)
  let response: Response
  try { response = await fetcher(`${PWNED_HOST}/range/${prefix}`, { headers: { 'Add-Padding': 'true' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }) }
  catch { throw new Error('The leak check could not reach Have I Been Pwned. Check your internet connection.') }
  if (!response.ok) throw new Error(`Have I Been Pwned did not answer (${response.status}). Try again later.`)
  return countInRange(await response.text(), suffix)
}

/** Checks each distinct password once. Returns entry id → number of times seen in breaches (only those > 0). */
export async function checkLeaks(entries: { id: string; password: string }[], fetcher: typeof fetch = fetch, onProgress?: (done: number, total: number) => void) {
  const byPassword = new Map<string, string[]>()
  for (const entry of entries) if (entry.password) byPassword.set(entry.password, [...(byPassword.get(entry.password) ?? []), entry.id])
  const passwords = [...byPassword.keys()]
  const found = new Map<string, number>()
  let done = 0
  for (const password of passwords) {
    const count = await pwnedCount(password, fetcher)
    if (count > 0) for (const id of byPassword.get(password)!) found.set(id, count)
    onProgress?.(++done, passwords.length)
  }
  return found
}
