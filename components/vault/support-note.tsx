'use client'
import { t } from '@/lib/i18n'

import { useEffect, useState } from 'react'
import { Coffee, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { answerSupport, loadSupport, markShown, saveSupport, supportStage, supportText, SUPPORT_URL, type SupportAnswer, type SupportStage } from '@/lib/support'

/**
 * A quiet "Support VAULT" note, a few seconds after unlocking (never at start). Counting and the
 * decision happen on this device only (lib/support.ts). `unlock` changes with every unlock.
 */
export function SupportNote({ unlock, enabled }: { unlock: number; enabled: boolean }) {
  const [note, setNote] = useState<{ stage: SupportStage; unlocks: number } | null>(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    setNote(null)
    if (!enabled) return
    const timer = window.setTimeout(() => {
      const now = Date.now()
      const state = loadSupport(now)
      const stage = supportStage(state, now)
      if (!stage) return
      saveSupport(markShown(state))
      setLeaving(false)
      setNote({ stage, unlocks: state.unlocks })
    }, 4000)
    return () => clearTimeout(timer)
  }, [unlock, enabled])
  if (!note) return null
  const answer = (choice: SupportAnswer) => {
    const now = Date.now()
    saveSupport(answerSupport(loadSupport(now), choice, now))
    setLeaving(true)
    window.setTimeout(() => setNote(null), 220)
  }
  return <aside role="dialog" aria-modal="false" aria-labelledby="support-note-title" className="support-note" data-leaving={leaving || undefined}>
    <div className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground" aria-hidden="true"><Coffee className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <h2 id="support-note-title" className="font-semibold">{note.stage === 'frequent' ? t('Thanks for using VAULT') : t('Still here, still free')}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{supportText(note.stage, note.unlocks)}</p>
      </div>
      <Button variant="ghost" size="icon-sm" className="-mr-1 -mt-1 rounded-full" aria-label={t('Later')} onClick={() => answer('later')}><X /></Button>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" onClick={() => answer('support')} className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm">{t('Support VAULT')}</a>
      <Button variant="ghost" className="h-10 rounded-full" onClick={() => answer('later')}>{t('Later')}</Button>
      <Button variant="ghost" className="h-10 rounded-full text-muted-foreground" onClick={() => answer('never')}>{t('No thanks')}</Button>
    </div>
  </aside>
}
