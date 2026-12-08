/** İstifadəçini bloklama təsdiq vərəqi (profil, şərh və digər sosial ekranlarda ortaqdır). */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
import { t } from '../i18n/az'
import { errorMessage } from '../lib/errorMsg'
import { invalidateAfter, social, type UserCard } from '../lib/social'
import { Button, ErrorBox, P, Sheet } from './ui'

export function BlockSheet({
  visible,
  card,
  onClose,
  onDone,
}: {
  visible: boolean
  card: UserCard
  onClose: () => void
  onDone: () => void
}) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const busyRef = useRef(false)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  // Vərəq hər dəfə açılanda (və ya hədəf dəyişəndə) köhnə xəta silinir.
  useEffect(() => {
    if (visible) setErr(null)
  }, [visible, card.no])

  const close = () => {
    if (busyRef.current) return
    onClose()
  }

  const go = async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setErr(null)
    try {
      await social.block(card.no, true)
      await invalidateAfter(qc, { kind: 'block', no: card.no })
      await qc.invalidateQueries({ queryKey: ['search'] })
      AccessibilityInfo.announceForAccessibility(t.abuse.blockedA11y)
      if (aliveRef.current) onDone()
    } catch (e) {
      if (aliveRef.current) setErr(errorMessage(e))
    } finally {
      busyRef.current = false
      if (aliveRef.current) setBusy(false)
    }
  }

  return (
    <Sheet visible={visible} onClose={close} testID="block-sheet" title={t.abuse.blockTitle(card.name)}>
      <P dim>{t.abuse.blockBody}</P>
      <ErrorBox message={err} />
      <Button
        variant="danger"
        testID="block-go"
        label={t.abuse.block}
        loading={busy}
        onPress={() => { void go() }}
      />
      <Button
        variant="quiet"
        testID="block-cancel"
        label={t.common.cancel}
        onPress={close}
        disabled={busy}
      />
    </Sheet>
  )
}
