import { test } from 'node:test'
import assert from 'node:assert/strict'
import de from '../lib/locales/de.json'
import { setLanguage, t } from '../lib/i18n'

const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()

test('German texts keep every placeholder of the English original', () => {
  for (const [english, german] of Object.entries(de as Record<string, string>)) assert.deepEqual(names(german), names(english), english)
})

test('t() falls back to English and fills placeholders', () => {
  assert.equal(t('Search {n} logins', { n: 3 }), 'Search 3 logins')
  assert.equal(t('A text nobody translated'), 'A text nobody translated')
})

test('German is used once chosen, English again after switching back', () => {
  const storage = new Map<string, string>()
  ;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) }
  setLanguage('de')
  assert.equal(t('Search {n} logins', { n: 3 }), '3 Logins durchsuchen')
  setLanguage('en')
  assert.equal(t('Save'), 'Save')
})
