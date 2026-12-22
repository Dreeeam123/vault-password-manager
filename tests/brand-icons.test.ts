import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { MULTICOLOR_BRANDS, brandGlyphColors } from '../lib/brands'
import { emptyVault, vaultSchema } from '../lib/types'

test('original icons keep dark and light logos readable', () => {
  assert.deepEqual(brandGlyphColors('000000'), { dark: 'var(--foreground)', light: 'var(--foreground)' })
  assert.deepEqual(brandGlyphColors('5865F2'), { dark: '#5865F2', light: '#5865F2' })
  assert.match(brandGlyphColors('FFFC00').light, /black/)
  assert.match(brandGlyphColors('4A154B').dark, /white/)
})

test('multicolour logos ship with the app', () => {
  for (const slug of MULTICOLOR_BRANDS) assert.ok(existsSync(`public/brands/c/${slug}.svg`), slug)
})

test('icon style defaults to original and older vaults get it', () => {
  assert.equal(emptyVault().settings.iconStyle, 'original')
  const { iconStyle, ...older } = emptyVault().settings
  void iconStyle
  assert.equal(vaultSchema.parse({ ...emptyVault(), settings: older }).settings.iconStyle, 'original')
  assert.equal(vaultSchema.parse({ ...emptyVault(), settings: { ...older, iconStyle: 'brand' } }).settings.iconStyle, 'brand')
})
