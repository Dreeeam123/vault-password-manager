'use client'
import { t } from '@/lib/i18n'

import { useEffect, useState } from 'react'
import { Vibrate } from 'lucide-react'
import { systemHapticsOff } from '@/lib/native'

/**
 * Shown when Android's own touch haptics are off: the app follows that setting, so it cannot
 * vibrate until it is turned on. Re-checks when the person comes back from the system settings.
 */
export function HapticsOffHint({ className }: { className?: string }) {
  const [off, setOff] = useState(false)
  useEffect(() => {
    let alive = true
    const check = () => { void systemHapticsOff().then(value => { if (alive) setOff(value) }) }
    check()
    const onVisible = () => { if (!document.hidden) check() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  if (!off) return null
  return <p role="note" className={`flex items-start gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] px-4 py-3 text-sm leading-relaxed ${className ?? ''}`}>
    <Vibrate className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <span>{t('Touch vibration is off on this phone, so Vault can’t vibrate yet. Turn it on in the phone’s Settings → Sound & vibration → Vibration & haptics → Touch feedback (names vary by phone).')}</span>
  </p>
}
