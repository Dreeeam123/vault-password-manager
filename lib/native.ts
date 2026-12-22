import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core'

export const isNative = () => Capacitor.isNativePlatform()

declare global {
  interface Window {
    /** Injected by the Electron preload script in the Windows app. */
    vaultDesktop?: Readonly<{ platform: string; electron: string; titleBar?: number; setColors?: (background: string, symbols: string) => void }>
  }
}

/** True inside the packaged Windows (Electron) app; false on Android and in the browser. */
export const isDesktop = () => typeof window !== 'undefined' && window.vaultDesktop !== undefined

// Haptics: Off, Subtle (default) or Strong, chosen in Settings. The choice also lives outside the
// encrypted vault (a plain level, nothing secret) so unlock feedback respects it before the vault opens.
export type HapticLevel = 'off' | 'subtle' | 'strong'
type Moment = 'tick' | 'threshold' | 'confirm' | 'reject' | 'double' | 'heavy'
const HAPTICS_KEY = 'vault.haptics'
let level: HapticLevel | null = null
function hapticLevel(): HapticLevel {
  if (level === null) {
    try { const stored = localStorage.getItem(HAPTICS_KEY); level = stored === 'off' || stored === 'strong' ? stored : 'subtle' } catch { level = 'subtle' }
  }
  return level
}
export function setHapticLevel(next: HapticLevel) {
  level = next
  try { localStorage.setItem(HAPTICS_KEY, next) } catch { /* private mode: the in-memory level still applies */ }
}

// Android: our own plugin (android/…/VaultHapticsPlugin.java): crisp system clicks tagged as touch
// vibration, so they follow the phone's Touch feedback setting. Capacitor Haptics' selectionChanged()
// does nothing without a selectionStart() first, which is why ticks were silent in early betas.
export type HapticDiagnosis = { sdk: number; device: string; hasVibrator: boolean; amplitudeControl: boolean; predefinedSupported: boolean | 'unknown'; touchFeedback: boolean | 'unknown'; ringer: string }
export type HapticTest = 'oneshot' | 'long' | 'predefined' | 'view' | 'touch' | 'notification'
const VaultHaptics = registerPlugin<{
  perform(options: { type: Moment; strength: 'subtle' | 'strong' }): Promise<{ played: string }>
  diagnose(): Promise<HapticDiagnosis>
  test(options: { method: HapticTest }): Promise<{ played: string }>
}>('VaultHaptics')
const androidHaptics = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('VaultHaptics')
/** Device facts for Settings → Haptics → Test. No vault data. Null where the plugin is missing. */
export async function hapticDiagnose(): Promise<HapticDiagnosis | null> {
  if (!isNative() || !androidHaptics()) return null
  return VaultHaptics.diagnose()
}
/** Plays one method on its own and says whether Android accepted it. */
export async function hapticTest(method: HapticTest): Promise<string> {
  if (!isNative()) return 'not a phone'
  if (!androidHaptics()) return 'plugin missing'
  try { return (await VaultHaptics.test({ method })).played } catch (error) { return `error: ${error instanceof Error ? error.message : 'unknown'}` }
}
/** True when Android's own touch haptics are off, so the app cannot vibrate until they are on. */
export async function systemHapticsOff(): Promise<boolean> {
  const info = await hapticDiagnose().catch(() => null)
  return info?.touchFeedback === false
}
/** What the last haptic call reported, shown in the test sheet. */
export let lastHaptic = 'none yet'
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function feel(moment: Moment, forced?: HapticLevel) {
  const current = forced ?? hapticLevel()
  if (!isNative()) return
  if (current === 'off') { lastHaptic = `${moment}: off in Settings`; return }
  const strength = current === 'strong' ? 'strong' : 'subtle'
  if (androidHaptics()) {
    try { lastHaptic = `${moment}/${strength}: ${(await VaultHaptics.perform({ type: moment, strength })).played}` }
    catch (error) { lastHaptic = `${moment}/${strength}: error ${error instanceof Error ? error.message : 'unknown'}` }
    return
  }
  if (Capacitor.getPlatform() === 'android') lastHaptic = `${moment}/${strength}: plugin missing, Capacitor fallback`
  // iOS (and Android without the plugin): Capacitor Haptics, UIKit feedback generators on iOS.
  const module = await import('@capacitor/haptics').catch(() => null)
  if (!module) return
  const { Haptics, ImpactStyle, NotificationType } = module
  const strong = strength === 'strong'
  const run = async () => {
    switch (moment) {
      case 'tick':
        if (strong) return Haptics.impact({ style: ImpactStyle.Light })
        await Haptics.selectionStart(); await Haptics.selectionChanged(); return Haptics.selectionEnd()
      case 'threshold': return Haptics.impact({ style: strong ? ImpactStyle.Medium : ImpactStyle.Light })
      case 'confirm': return Haptics.notification({ type: NotificationType.Success })
      case 'reject': return Haptics.notification({ type: NotificationType.Error })
      case 'heavy': return Haptics.impact({ style: strong ? ImpactStyle.Heavy : ImpactStyle.Medium })
      case 'double':
        await Haptics.impact({ style: strong ? ImpactStyle.Heavy : ImpactStyle.Medium }); await pause(110)
        return Haptics.impact({ style: strong ? ImpactStyle.Heavy : ImpactStyle.Medium })
    }
  }
  await run().catch(() => undefined)
}

/** Light tick: tabs, switches, favorites, PIN keys, a new generated password. */
export const hapticTap = () => feel('tick')
export const hapticToggle = hapticTap
/** A swipe crossed the point where letting go runs the action. */
export const hapticThreshold = () => feel('threshold')
/** Something was copied. */
export const hapticCopy = () => feel('confirm')
/** Double click: a login moved to the trash. */
export const hapticTrash = () => feel('double')
/** Firm click: the vault locked. */
export const hapticImpact = () => feel('heavy')
/** The vault opened. */
export const hapticSuccess = () => feel('confirm')
/** Wrong PIN, password or recovery phrase. */
export const hapticError = () => feel('reject')
/** Plays one sample at a level, so changing the setting can be felt right away. */
export const hapticPreview = (preview: HapticLevel) => feel('confirm', preview)

/** Status and gesture bar icons follow the in-app light/dark mode. */
export async function applySystemBars(dark: boolean) {
  if (!isNative()) return
  await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined)
}

/**
 * Android hardware/gesture back. The handler returns true when it consumed the
 * press; otherwise the app is sent to the background like a native app would be
 * (instead of being destroyed and re-launched cold).
 */
export async function onBackButton(handler: () => boolean) {
  if (!isNative()) return () => undefined
  const { App } = await import('@capacitor/app')
  const listener = await App.addListener('backButton', () => { if (!handler()) void App.minimizeApp() })
  return () => { void listener.remove() }
}

/**
 * Closes the topmost open dialog, sheet, menu or select, if any. Base UI marks open popups with
 * data-open (the old selector only knew data-state="open", so Back left the app from dialogs).
 */
export function dismissTopLayer() {
  const layers = document.querySelectorAll<HTMLElement>('[role="dialog"][data-open], [role="alertdialog"][data-open], [role="dialog"][data-state="open"], [role="listbox"][data-open], [role="menu"][data-open]')
  const layer = layers[layers.length - 1]
  if (!layer) return false
  layer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  return true
}

// Screens with their own "previous step" (e.g. onboarding) register here; the newest one wins.
const backSteps: (() => boolean)[] = []
/** Registers a handler for Back that returns true when it went a step back. Returns the unregister function. */
export function onBackStep(handler: () => boolean) {
  backSteps.push(handler)
  return () => { const index = backSteps.lastIndexOf(handler); if (index >= 0) backSteps.splice(index, 1) }
}
export const backStep = () => backSteps.length > 0 && backSteps[backSteps.length - 1]()
