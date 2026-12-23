'use client'
import { t } from '@/lib/i18n'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { hapticDiagnose, hapticPreview, hapticTest, lastHaptic, type HapticDiagnosis, type HapticTest, type HapticLevel } from '@/lib/native'

const TESTS: [HapticTest, string][] = [['oneshot', 'Short buzz (40 ms)'], ['long', 'Long buzz (120 ms)'], ['predefined', 'System heavy click'], ['view', 'Touch feedback click'], ['touch', 'Buzz as touch vibration'], ['notification', 'Buzz as notification vibration']]

/**
 * Settings → Haptics → Test. Plays each vibration method on its own and shows what the phone
 * reports, so "it does not vibrate" can be traced to the device or to the app. No vault data.
 */
export function HapticTestDialog({ level, onClose }: { level: HapticLevel; onClose: () => void }) {
  const [info, setInfo] = useState<HapticDiagnosis | null | 'error'>(null)
  const [results, setResults] = useState<Partial<Record<HapticTest | 'app', string>>>({})
  useEffect(() => { hapticDiagnose().then(setInfo, () => setInfo('error')) }, [])
  async function run(method: HapticTest) {
    setResults(current => ({ ...current, [method]: '…' }))
    const played = await hapticTest(method)
    setResults(current => ({ ...current, [method]: played }))
  }
  const yesNo = (value: boolean | 'unknown') => value === 'unknown' ? 'unknown' : value ? 'yes' : 'no'
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent><DialogHeader><DialogTitle>{t('Test haptics')}</DialogTitle><DialogDescription>{t('Tap each test and note which ones you feel.')}</DialogDescription></DialogHeader>
    <div className="flex flex-col gap-2">
      <Button variant="outline" className="justify-between" onClick={async () => { await hapticPreview(level === 'off' ? 'strong' : level); setResults(current => ({ ...current, app: lastHaptic })) }}>{t('As the app does it (')}{level === 'off' ? 'strong' : level})<span className="text-xs text-muted-foreground">{results.app ?? ''}</span></Button>
      {TESTS.map(([method, label]) => <Button key={method} variant="outline" className="justify-between" onClick={() => void run(method)}>{t(label)}<span className="text-xs text-muted-foreground">{results[method] ?? ''}</span></Button>)}
    </div>
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-2xl bg-secondary/60 p-4 text-xs">
      {info === 'error' ? <><dt>{t('Plugin')}</dt><dd>{t('did not answer')}</dd></>
        : info === null ? <><dt>{t('Plugin')}</dt><dd>{t('not available')}</dd></>
        : <>
          <dt className="text-muted-foreground">{t('Device')}</dt><dd>{info.device}{t(', Android SDK')}{' '}{info.sdk}</dd>
          <dt className="text-muted-foreground">{t('Vibrator')}</dt><dd>{yesNo(info.hasVibrator)}</dd>
          <dt className="text-muted-foreground">{t('Strength control')}</dt><dd>{yesNo(info.amplitudeControl)}</dd>
          <dt className="text-muted-foreground">{t('System clicks')}</dt><dd>{yesNo(info.predefinedSupported)}</dd>
          <dt className="text-muted-foreground">{t('Touch feedback')}</dt><dd>{yesNo(info.touchFeedback)}</dd>
          <dt className="text-muted-foreground">{t('Ringer')}</dt><dd>{info.ringer}</dd>
        </>}
      <dt className="text-muted-foreground">{t('Last app haptic')}</dt><dd className="break-words">{results.app ?? lastHaptic}</dd>
    </dl>
  </DialogContent></Dialog>
}
