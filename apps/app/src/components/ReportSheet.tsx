/** Şərh, nailiyyət və ya profil haqqında şikayət vərəqi (bütün giriş nöqtələrində ortaqdır). */
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { t } from '../i18n/az'
import { errorMessage } from '../lib/errorMsg'
import { social, type ContentReportReason, type ReportKind, type UserCard } from '../lib/social'
import { space } from '../theme'
import { BlockSheet } from './BlockSheet'
import { Button, ErrorBox, Field, Group, H, Icon, ListRow, P, Sheet, usePalette } from './ui'

const REASONS: ContentReportReason[] = [
  'spam',
  'harassment',
  'hate',
  'sexual',
  'impersonation',
  'other',
]

export function ReportSheet({
  visible,
  target,
  onClose,
  onReported,
  onBlocked,
  live,
}: {
  visible: boolean
  target: { kind: ReportKind; target: number; name: string; card?: UserCard }
  /** Canlı dərs: şikayət iştirakçı kimi göndərilir (nömrə yox), başlıqda adı yazılır. Cavabdakı kart bloklama üçündür. */
  live?: (reason: ContentReportReason, note: string | undefined) => Promise<UserCard>
  onClose: () => void
  onReported: () => void
  onBlocked?: () => void
}) {
  const colors = usePalette()
  const [reason, setReason] = useState<ContentReportReason | null>(null)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const [liveCard, setLiveCard] = useState<UserCard | null>(null)
  const card = live ? liveCard : target.card

  const sendingRef = useRef(false)
  const reportedRef = useRef(false)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  // Vərəq hər dəfə açılanda forma və nəticə vəziyyəti sıfırlanır.
  useEffect(() => {
    if (!visible) return
    reportedRef.current = false
    setReason(null)
    setNote('')
    setErr(null)
    setSent(false)
    setBlockOpen(false)
    setLiveCard(null)
  }, [visible])

  const finish = () => {
    onClose()
    if (reportedRef.current) {
      reportedRef.current = false
      onReported()
    }
  }

  const close = () => {
    if (sendingRef.current) return
    finish()
  }

  // `onReported` siyahını yeniləyib şikayət olunan sətri dərhal silə bildiyi üçün
  // yalnız vərəq bağlananda çağırılır — əks halda nəticə ekranı və bloklama seçimi itər.
  const send = async () => {
    if (!reason || sendingRef.current) return
    sendingRef.current = true
    setSending(true)
    setErr(null)
    const trimmed = note.trim()
    try {
      const got = live
        ? await live(reason, trimmed || undefined)
        : await social.report({ kind: target.kind, target: target.target, reason, note: trimmed || undefined }).then(() => null)
      if (!aliveRef.current) return
      setLiveCard(got)
      reportedRef.current = true
      setSent(true)
      AccessibilityInfo.announceForAccessibility(t.abuse.sentTitle)
    } catch (e) {
      if (aliveRef.current) setErr(errorMessage(e))
    } finally {
      sendingRef.current = false
      if (aliveRef.current) setSending(false)
    }
  }

  return (
    <>
      <Sheet
        visible={visible && !blockOpen}
        onClose={close}
        title={live ? t.abuse.reportAbout(target.name) : t.abuse.reportTitle[target.kind]}
        testID="report-sheet"
      >
        {sent ? (
          <>
            <View style={styles.sentHead}>
              <Icon name="check" size={32} color={colors.ok} />
              <H level={3}>{t.abuse.sentTitle}</H>
              <P dim small style={styles.sentBody}>
                {live ? t.abuse.sentBodyLive : t.abuse.sentBody}
              </P>
            </View>
            {card ? (
              <Button
                variant="ghost"
                testID="report-then-block"
                icon="ban"
                label={t.abuse.blockToo(card.name)}
                onPress={() => setBlockOpen(true)}
              />
            ) : null}
            <Button
              variant="quiet"
              testID="report-done"
              label={t.common.done}
              onPress={finish}
            />
          </>
        ) : (
          <>
            <P dim small>{t.abuse.reportLead}</P>
            <Group>
              {REASONS.map((r) => (
                <ListRow
                  key={r}
                  testID={`report-${r}`}
                  title={t.abuse.reasons[r]}
                  right={reason === r ? <Icon name="check" color={colors.gold} /> : undefined}
                  label={
                    reason === r
                      ? `${t.abuse.reasons[r]}, ${t.welcome.selected}`
                      : t.abuse.reasons[r]
                  }
                  onPress={() => {
                    if (!sendingRef.current) setReason(r)
                  }}
                />
              ))}
            </Group>
            {reason ? (
              <Field
                testID="report-note"
                label={t.abuse.note}
                placeholder={t.abuse.notePh}
                multiline
                maxLength={300}
                value={note}
                onChangeText={setNote}
                editable={!sending}
                style={styles.noteInput}
              />
            ) : null}
            <ErrorBox message={err} />
            <Button
              testID="report-send"
              label={t.abuse.send}
              disabled={!reason || sending}
              loading={sending}
              onPress={() => {
                void send()
              }}
              style={styles.sendBtn}
            />
            <Button
              variant="quiet"
              testID="report-cancel"
              label={t.common.cancel}
              disabled={sending}
              onPress={close}
            />
          </>
        )}
      </Sheet>

      {card ? (
        <BlockSheet
          visible={blockOpen}
          card={card}
          onClose={() => setBlockOpen(false)}
          onBlocked={onBlocked}
          onDone={() => {
            setBlockOpen(false)
            finish()
          }}
        />
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  sentHead: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  sentBody: {
    textAlign: 'center',
  },
  noteInput: {
    minHeight: 88,
    paddingVertical: space.md,
    textAlignVertical: 'top',
  },
  sendBtn: {
    minHeight: 54,
  },
})
