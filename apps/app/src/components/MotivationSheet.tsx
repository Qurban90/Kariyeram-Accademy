/** Gündəlik motivasiya pəncərəsi (ADR 0019): bir cümlə və "Başla". Qaydaları `lib/motivation.ts`-dədir. */
import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { api } from '../lib/api'
import { markNudgeDay, nudgeDecision, nudgeText, readNudge } from '../lib/motivation'
import { bakuDate } from '../lib/progress'
import { useDiary } from '../lib/queries'
import { font, space, type Palette } from '../theme'
import { Button, Icon, Sheet, Text, usePalette, useSheet } from './ui'

/** `ready`: ekran yüklənib, bələdçi açıq deyil və başlanacaq mövzu var. */
export function MotivationSheet({ ready, onStart }: { ready: boolean; onStart: () => void }) {
  const colors = usePalette()
  const s = useSheet(makeS)
  const diary = useDiary()
  const [text, setText] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const checking = useRef(false)
  const focused = useRef(false)

  const entries = diary.data
  const check = useCallback(async () => {
    if (!ready || !entries || checking.current) return
    checking.current = true
    try {
      const now = new Date()
      const today = bakuDate(now)
      const doneToday = entries.some((e) => e.kind === 'test' && bakuDate(e.created_at) === today)
      const what = nudgeDecision({ ...(await readNudge()), today, doneToday })
      if (what === 'skip') return
      const top = what === 'show' ? await api.motivation().catch(() => null) : null
      // Sorğu gedərkən tələbə başqa ekrana keçibsə (məs. test açıbsa) pəncərə çıxmır, gün də yazılmır.
      if (!focused.current) return
      await markNudgeDay(today)
      if (what === 'show') { setText(nudgeText(top, now)); setOpen(true) }
    } finally { checking.current = false }
  }, [ready, entries])

  useFocusEffect(useCallback(() => {
    focused.current = true
    void check()
    return () => { focused.current = false }
  }, [check]))
  // Tətbiq gecədən açıq qalıbsa ertəsi gün ön plana qayıdanda yoxlanır.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active' && focused.current) void check() })
    return () => sub.remove()
  }, [check])

  return (
    <Sheet testID="nudge" visible={open} title={t.nudge.title} onClose={() => setOpen(false)}>
      <View style={s.body}>
        <View style={s.icon}><Icon name="flame" size={26} color={colors.onBand} strokeWidth={2} /></View>
        <Text testID="nudge-text" style={s.text}>{text}</Text>
      </View>
      <Button testID="nudge-start" label={t.common.start} onPress={() => { setOpen(false); onStart() }} style={s.btn} />
    </Sheet>
  )
}

const makeS = (colors: Palette) => StyleSheet.create({
  body: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.band },
  text: { flex: 1, color: colors.ivory, fontSize: font.h3, lineHeight: 25, fontWeight: '600' },
  btn: { minHeight: 54 },
})
