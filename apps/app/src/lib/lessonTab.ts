/** Vebdə səsli dərsi yeni vərəqdə açan əməl (fənn otağı və dərs ekranı). Məntiq `voicedLesson.ts`-dədir. */
import { useState } from 'react'
import { errorText, t } from '../i18n/az'
import { api } from './api'
import { openLessonTab, type LessonTab } from './voicedLesson'

/** Boş vərəq; bilet gələnə qədər içində "Dərs açılır…" yazılır. */
function openBlank(): LessonTab | null {
  const w = window.open('', '_blank')
  if (!w) return null
  try {
    w.document.title = t.lesson.opening
    w.document.body.textContent = t.lesson.opening
  } catch { /* mətn mütləq deyil */ }
  return w
}

export function useLessonTab() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const open = async (id: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    const code = await openLessonTab(openBlank, async () => (await api.lessonTicket(id)).url)
    setBusy(false)
    setError(code ? errorText(code) : null)
  }
  return { open, busy, error }
}
