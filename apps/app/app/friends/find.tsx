/** Dost axtarışı (`/friends/find`): tələbə nömrəsi və ya istifadəçi adı ilə yalnız təsdiqdə axtarış. */
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Keyboard, StyleSheet, View } from 'react-native'
import { UserRow } from '../../src/components/social'
import { Badge, Button, Empty, ErrorBox, Field, Group, ListRow, P, Screen } from '../../src/components/ui'
import { errorText, t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { searchBadgeLabel } from '../../src/lib/relationUi'
import { social } from '../../src/lib/social'
import { classifySearch } from '../../src/lib/username'

export default function FindFriendScreen() {
  const [q, setQ] = useState('')
  const [qErr, setQErr] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState<string | null>(null)

  // Eyni normallaşdırılmış sorğu 30 san ərzində keşdən gəlir (server limiti: 10/dəq).
  const res = useQuery({
    queryKey: ['search', submitted],
    queryFn: () => social.search(submitted ?? ''),
    enabled: submitted !== null,
    staleTime: 30_000,
  })

  // Yazarkən axtarış edilmir: yalnız mətn yenilənir və sahə xətası təmizlənir.
  const onChange = (value: string) => {
    setQ(value)
    if (qErr !== null) setQErr(null)
  }

  const search = () => {
    const s = classifySearch(q)
    if (s.kind === 'bad') {
      setQErr(errorText('bad_q'))
      return
    }
    if (res.isFetching) return
    setQErr(null)
    Keyboard.dismiss()
    const norm = s.kind === 'no' ? String(s.no) : s.username
    if (submitted === norm) {
      if (res.isStale) void res.refetch()
    } else {
      setSubmitted(norm)
    }
  }

  let resultNode: ReactNode = null
  if (submitted !== null) {
    if (res.isFetching && !res.data) {
      resultNode = null
    } else if (res.error) {
      resultNode = (
        <ErrorBox
          message={res.error instanceof ApiFailure ? res.error.message : String(res.error)}
        />
      )
    } else if (res.data?.result) {
      const c = res.data.result
      const label = searchBadgeLabel(c.relation)
      resultNode = (
        <Group>
          <UserRow
            testID="search-result"
            card={c}
            right={label ? <Badge label={label} /> : undefined}
            onPress={() =>
              c.relation === 'self'
                ? router.push('/profile')
                : router.push({ pathname: '/profile/[no]', params: { no: String(c.no) } })
            }
          />
        </Group>
      )
    } else if (res.data && res.data.result === null) {
      resultNode = (
        <Empty
          icon="search"
          title={t.friends.notFound}
          sub={t.friends.notFoundSub}
          testID="search-empty"
        />
      )
    }
  }

  return (
    <Screen back keyboard title={t.friends.find}>
      <P dim>{t.friends.findLead}</P>

      <Field
        testID="friend-q"
        label={t.friends.qLabel}
        placeholder={t.friends.qPh}
        value={q}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={32}
        returnKeyType="search"
        onSubmitEditing={search}
        error={qErr}
      />

      <Button
        testID="friend-search"
        icon="search"
        label={t.friends.search}
        disabled={q.trim() === ''}
        loading={res.isFetching}
        onPress={search}
        style={styles.searchBtn}
      />

      <View accessibilityLiveRegion="polite">{resultNode}</View>

      <Group>
        <ListRow
          testID="open-scan"
          icon="scan"
          title={t.qr.scan}
          onPress={() => router.push('/qr/scan')}
        />
        <ListRow
          testID="open-my-qr"
          icon="qr"
          title={t.qr.mine}
          onPress={() => router.push('/qr')}
        />
      </Group>
    </Screen>
  )
}

const styles = StyleSheet.create({
  searchBtn: {
    minHeight: 54,
  },
})
