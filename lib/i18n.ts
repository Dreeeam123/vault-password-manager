import { useSyncExternalStore } from 'react'
import de from './locales/de.json'

/**
 * App languages. English text is the key, so a missing translation shows the English original.
 * The choice is a non-secret device setting (localStorage), so the lock screen is translated too.
 */
export const LANGUAGES = [['auto', 'Device language'], ['en', 'English'], ['de', 'Deutsch']] as const
export type Language = 'en' | 'de'
export type LanguageChoice = Language | 'auto'
const DICTIONARIES: Record<Exclude<Language, 'en'>, Record<string, string>> = { de }
const KEY = 'vault.lang'

let current: Language = 'en'
const listeners = new Set<() => void>()

export function storedLanguage(): LanguageChoice {
  try { const value = localStorage.getItem(KEY); return value === 'en' || value === 'de' ? value : 'auto' } catch { return 'auto' }
}
function resolve(choice: LanguageChoice): Language {
  if (choice !== 'auto') return choice
  const device = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]
  return device.some(tag => /^de\b/i.test(tag)) ? 'de' : 'en'
}
function apply(language: Language) {
  if (language === current) return
  current = language
  if (typeof document !== 'undefined') document.documentElement.lang = language
  listeners.forEach(listener => listener())
}
/** Called once after the first render, so the prerendered English page hydrates cleanly. */
export function startLanguage() { apply(resolve(storedLanguage())) }
export function setLanguage(choice: LanguageChoice) {
  try { if (choice === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, choice) } catch { /* device setting only */ }
  apply(resolve(choice))
}
export const language = () => current
export function useLanguage() {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener) }, () => current, () => 'en' as Language)
}

/**
 * Translates an English UI text. `{name}` placeholders are filled from `vars`.
 * "Next@@code" is "Next" in English but its own key, for words that translate differently by context.
 */
export function t(text: string, vars?: Record<string, string | number>): string {
  const english = text.includes('@@') ? text.slice(0, text.indexOf('@@')) : text
  const translated = current === 'en' ? english : DICTIONARIES[current][text] ?? english
  return vars ? translated.replace(/\{(\w+)\}/g, (match, name: string) => name in vars ? String(vars[name]) : match) : translated
}
