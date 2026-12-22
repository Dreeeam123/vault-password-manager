import type { Entry } from './types'
import { serviceForCategory } from './services'

export type Brand = { slug: string; title: string; hex: string; aliases: string[] }
export type BrandIndex = { bySlug: Map<string, Brand>; byName: Map<string, Brand> }

const key = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '')
// Hosts whose first label says nothing about the service.
const GENERIC = new Set(['www', 'www2', 'm', 'app', 'apps', 'web', 'login', 'signin', 'auth', 'account', 'accounts', 'id', 'my', 'secure', 'portal', 'mail'])
// Second-level suffixes like co.uk, where the brand sits one label further left.
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'gov', 'ac', 'edu'])

export function buildBrandIndex(list: Brand[]): BrandIndex {
  const bySlug = new Map<string, Brand>(), byName = new Map<string, Brand>()
  for (const brand of list) {
    bySlug.set(brand.slug, brand)
    for (const name of [brand.slug, brand.title, ...brand.aliases]) { const k = key(name); if (k && !byName.has(k)) byName.set(k, brand) }
  }
  return { bySlug, byName }
}

/** The service a web address belongs to: "accounts.google.com" gives "google", "bbc.co.uk" gives "bbc". */
export function hostBrandName(url: string): string | null {
  let host: string
  try { host = new URL(url).hostname.toLowerCase() } catch { return null }
  const labels = host.split('.').filter(Boolean)
  if (labels.length < 2 || /^\d+$/.test(labels.at(-1)!)) return null
  let end = labels.length - 1
  if (labels.length >= 3 && SECOND_LEVEL.has(labels[end - 1]) && labels[end].length === 2) end--
  const name = labels[end - 1]
  return name && !GENERIC.has(name) ? name : null
}

/**
 * Picks the icon for a login: the one the person chose, then a match on the website,
 * then on the title. Returns null when nothing matches, so the tile shows a letter.
 */
export function brandFor(entry: Pick<Entry, 'icon' | 'url' | 'title' | 'category'>, index: BrandIndex | undefined): Brand | null {
  if (!index) return null
  if (entry.icon) return index.bySlug.get(entry.icon) ?? null
  const host = hostBrandName(entry.url)
  const fromHost = host ? index.byName.get(key(host)) : undefined
  if (fromHost) return fromHost
  const fromTitle = index.byName.get(key(entry.title))
  if (fromTitle) return fromTitle
  const service = serviceForCategory(entry.category)
  return service ? index.bySlug.get(service.slug) ?? null : null
}

function luminance(hex: string) {
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
  return .2126 * r + .7152 * g + .0722 * b
}

/** Logos that are more than one colour: drawn from their own file instead of a one-colour mask. */
export const MULTICOLOR_BRANDS = new Set(['google', 'microsoft'])

/**
 * Logo colour for the "original" style, on a light tint of the brand colour.
 * Near-black logos use the text colour so they stay visible in dark mode; very light ones darken in light mode.
 */
export function brandGlyphColors(hex: string): { dark: string; light: string } {
  const l = luminance(hex)
  if (l < .02) return { dark: 'var(--foreground)', light: 'var(--foreground)' }
  return {
    dark: l < .12 ? `color-mix(in srgb, #${hex} 55%, white)` : `#${hex}`,
    light: l > .45 ? `color-mix(in srgb, #${hex} 60%, black)` : `#${hex}`,
  }
}

/** White or near-black glyph, whichever reads better on the brand colour. */
export function brandInk(hex: string): string {
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
  const luminance = .2126 * r + .7152 * g + .0722 * b
  return luminance > .4 ? '#111111' : '#ffffff'
}
