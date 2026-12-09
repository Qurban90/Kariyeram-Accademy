/** Dostluq sorğuları (`/friends/requests`): gələn və göndərilən sorğular, qəbul/rədd/ləğv əməlləri. */
import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
import { FriendList, type FriendItem } from '../../src/components/FriendList'
import { UserRow } from '../../src/components/social'
import { Button, Empty, ErrorBox, Screen, Segmented } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { ApiFailure } from '../../src/lib/api'
import { fmtDate } from '../../src/lib/dates'
import { errorMessage } from '../../src/lib/errorMsg'
import { invalidateAfter, social, useFriends, type UserCard } from '../../src/lib/social'

type RequestTab = 'incoming' | 'outgoing'
type RequestAct = 'accept' | 'decline' | 'cancel'

export default function FriendRequestsScreen() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<RequestTab>('incoming')
  const [busy, setBusy] = useState<Partial<Record<number, RequestAct>>>({})
  const busyRef = useRef<Set<number>>(new Set())
  const [rowErr, setRowErr] = useState<string | null>(null)
  const aliveRef = useRef(true)

  // Hər iki siyahı sayları tab başlığında göstərmək üçün yüklənir.
  const inQ = useFriends('incoming')
  const outQ = useFriends('outgoing')

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const handleTab = useCallback((next: RequestTab) => {
    setTab(next)
    setRowErr(null)
  }, [])

  // Optimist yeniləmə yoxdur: server cavabından sonra keş yenilənir və sətir siyahıdan çıxır.
  const runAction = useCallback(async (card: UserCard, act: RequestAct) => {
    const { no } = card
    if (busyRef.current.has(no)) return
    busyRef.current.add(no)
    setBusy((prev) => ({ ...prev, [no]: act }))
    setRowErr(null)
    try {
      if (act === 'cancel') {
        const r = await social.cancel(no)
        await invalidateAfter(qc, { kind: 'cancel', no, relation: r.relation })
        await qc.invalidateQueries({ queryKey: ['search'] })
        if (aliveRef.current) {
          AccessibilityInfo.announceForAccessibility(t.friends.cancelledA11y)
        }
      } else {
        const accept = act === 'accept'
        const r = await social.respond(no, accept)
        await invalidateAfter(qc, { kind: 'respond', no, relation: r.relation })
        await qc.invalidateQueries({ queryKey: ['search'] })
        if (aliveRef.current) {
          AccessibilityInfo.announceForAccessibility(
            accept ? t.friends.acceptedA11y(card.name) : t.friends.declinedA11y,
          )
        }
      }
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 404) {
        // Sorğu bu arada geri götürülüb: xəta göstərmədən siyahını və axtarış keşini yeniləyirik.
        await invalidateAfter(qc, { kind: act === 'cancel' ? 'cancel' : 'respond', no, relation: 'none' })
        await qc.invalidateQueries({ queryKey: ['search'] })
      } else if (aliveRef.current) {
        setRowErr(errorMessage(e))
      }
    } finally {
      busyRef.current.delete(no)
      if (aliveRef.current) {
        setBusy((prev) => {
          if (prev[no] === undefined) return prev
          const next: Partial<Record<number, RequestAct>> = { ...prev }
          delete next[no]
          return next
        })
      }
    }
  }, [qc])

  const renderRequest = useCallback(
    (item: FriendItem) => {
      const { card } = item
      const { no } = card
      const rowAct = busy[no]
      const actions = tab === 'incoming' ? (
        <>
          <Button
            small
            variant="ghost"
            icon="check"
            testID={`req-accept-${no}`}
            label={t.friends.accept}
            loading={rowAct === 'accept'}
            disabled={rowAct !== undefined && rowAct !== 'accept'}
            onPress={() => { void runAction(card, 'accept') }}
          />
          <Button
            small
            variant="quiet"
            testID={`req-decline-${no}`}
            label={t.friends.decline}
            loading={rowAct === 'decline'}
            disabled={rowAct !== undefined && rowAct !== 'decline'}
            onPress={() => { void runAction(card, 'decline') }}
          />
        </>
      ) : (
        <Button
          small
          variant="quiet"
          testID={`req-cancel-${no}`}
          label={t.friends.cancel}
          loading={rowAct === 'cancel'}
          onPress={() => { void runAction(card, 'cancel') }}
        />
      )

      return (
        <UserRow
          testID={`req-${no}`}
          card={card}
          sub={fmtDate(item.since)}
          onPress={() => router.push({ pathname: '/profile/[no]', params: { no: String(no) } })}
          actions={actions}
        />
      )
    },
    [busy, runAction, tab],
  )

  const extraData = useMemo(() => ({ tab, busy }), [tab, busy])

  const activeQ = tab === 'incoming' ? inQ : outQ
  const inTotal = inQ.data?.pages[0]?.total
  const outTotal = outQ.data?.pages[0]?.total
  const inLabel = inTotal !== undefined ? t.friends.tabIncoming(inTotal) : t.friends.tabIncomingPlain
  const outLabel = outTotal !== undefined ? t.friends.tabOutgoing(outTotal) : t.friends.tabOutgoingPlain

  const header = (
    <>
      <Segmented
        value={tab}
        onChange={handleTab}
        options={[
          { value: 'incoming', label: inLabel, testID: 'req-incoming' },
          { value: 'outgoing', label: outLabel, testID: 'req-outgoing' },
        ]}
      />
      <ErrorBox message={rowErr} />
    </>
  )

  const empty = tab === 'incoming' ? (
    <Empty
      icon="bell"
      title={t.friends.noIncoming}
      sub={t.friends.noIncomingSub}
      action={t.friends.find}
      onAction={() => router.push('/friends/find')}
      testID="req-empty-incoming"
    />
  ) : (
    <Empty
      icon="userPlus"
      title={t.friends.noOutgoing}
      sub={t.friends.noOutgoingSub}
      action={t.friends.find}
      onAction={() => router.push('/friends/find')}
      testID="req-empty-outgoing"
    />
  )

  return (
    <Screen
      back
      title={t.friends.requests}
      scroll={false}
      padded={false}
    >
      <FriendList
        kind={tab}
        query={activeQ}
        header={header}
        empty={empty}
        renderItem={renderRequest}
        extraData={extraData}
      />
    </Screen>
  )
}
