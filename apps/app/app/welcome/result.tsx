/**
 * Qonaq mini səviyyə testinin nəticə ekranı: xal, fənlər üzrə siyahı, fərdi qeyd və girişə keçid.
 * Nə seçim, nə də test cavabı yoxdursa istifadəçi birbaşa giriş ekranına yönləndirilir.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Button, Card, Dock, Group, H, Icon, ListRow, Loading, P, RoomTheme, Screen, Section, Stat, usePalette, useSheet } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { markWelcomeSeen, readGuest, type StoredHooks } from '../../src/lib/guest'
import { guestRun, personalLine, scoreOf } from '../../src/onboarding/guestResult'
import type { Palette } from '../../src/theme'

function GuestResultInner() {
  const colors = usePalette()
  const st = useSheet(makeSt)
  const { reason } = useLocalSearchParams<{ reason?: string }>()
  const [hooks, setHooks] = useState<StoredHooks | null | undefined>(undefined)

  const { correct, answered } = scoreOf(guestRun.verdicts)
  const empty = hooks === null && answered === 0

  useEffect(() => {
    let alive = true
    void markWelcomeSeen()
    void readGuest().then((g) => {
      if (alive) setHooks(g.hooks)
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (empty) router.replace({ pathname: '/sign-in', params: { intent: 'login' } })
  }, [empty])

  if (hooks === undefined || empty) {
    return (
      <View style={st.root}>
        <Screen title={t.result.title}>
          <Loading />
        </Screen>
      </View>
    )
  }

  const rows = guestRun.items.flatMap((item) => {
    const verdict = guestRun.verdicts.get(item.question)
    return verdict ? [{ item, verdict }] : []
  })
  const line = personalLine(hooks, guestRun.verdicts)

  return (
    <View style={st.root}>
      <Screen
        title={t.result.title}
        dock={(
          <Dock>
            <Button
              testID="guest-save"
              label={t.guest.save}
              style={st.act}
              onPress={() => router.replace({ pathname: '/sign-in', params: { intent: 'save' } })}
            />
            <Button
              variant="quiet"
              testID="guest-have-account"
              label={t.welcome.haveAccount}
              onPress={() => router.replace({ pathname: '/sign-in', params: { intent: 'login' } })}
            />
          </Dock>
        )}
      >
        {answered > 0 ? (
          <Card tone="gold" style={st.scoreCard} testID="guest-score">
            <View accessible accessibilityLabel={t.guest.scoreA11y(correct, answered)}>
              <Stat value={`${correct}/${answered}`} label={t.guest.scoreLabel} />
            </View>
          </Card>
        ) : (
          <>
            <H level={2}>{t.guest.noTestTitle}</H>
            <P dim>{reason === 'failed' ? t.guest.noTestSub : t.guest.noTestSubNeutral}</P>
          </>
        )}

        {answered > 0 && rows.length > 0 ? (
          <Section title={t.guest.bySubject}>
            <Group>
              {rows.map(({ item, verdict }) => (
                <ListRow
                  key={item.question}
                  testID={`guest-subject-${item.subject}`}
                  title={item.subject_name}
                  sub={verdict.correct ? t.test.correct : verdict.chosen === null ? t.test.blank : t.test.wrong}
                  right={(
                    <Icon
                      name={verdict.correct ? 'check' : verdict.chosen === null ? 'minus' : 'x'}
                      size={20}
                      color={verdict.correct ? colors.ok : verdict.chosen === null ? colors.warn : colors.bad}
                    />
                  )}
                />
              ))}
            </Group>
          </Section>
        ) : null}

        {line ? <P testID="guest-line">{line}</P> : null}

        <P dim small>{t.guest.saveNote}</P>
        <P dim small>{t.subjects.bankNote}</P>
      </Screen>
    </View>
  )
}

const makeSt = (colors: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.board },
  scoreCard: { alignItems: 'center' },
  act: { minHeight: 54 },
})

/** Qapının arxası işıqlı sinifdir: qonaq nəticə ekranı sinif palitrası ilə açılır. */
export default function GuestResult() {
  return <RoomTheme><GuestResultInner /></RoomTheme>
}
