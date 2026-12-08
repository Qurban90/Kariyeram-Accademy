/** Bloklanan istifadəçilər siyahısı: bloklananları göstərir və blokdan çıxarmağa imkan verir. */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { UserRow } from '../../src/components/social'
import { Button, Empty, ErrorBox, Group, Loading, Screen } from '../../src/components/ui'
import { t } from '../../src/i18n/az'
import { errorMessage } from '../../src/lib/errorMsg'
import { invalidateAfter, social, useBlocks } from '../../src/lib/social'

export default function BlockedUsers() {
  const q = useBlocks()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<number | null>(null)
  const busyRef = useRef<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  // Optimist yeniləmə yoxdur: server cavabından sonra keş yenilənir və sətir siyahıdan çıxır.
  const unblock = async (no: number) => {
    if (busyRef.current !== null) return
    busyRef.current = no
    setBusy(no)
    setErr(null)
    try {
      await social.block(no, false)
      await invalidateAfter(qc, { kind: 'block', no })
    } catch (e) {
      if (aliveRef.current) setErr(errorMessage(e))
    } finally {
      busyRef.current = null
      if (aliveRef.current) setBusy(null)
    }
  }

  const items = q.data?.items

  return (
    <Screen back title={t.privacy.blocks}>
      {q.isLoading ? (
        <Loading />
      ) : q.error && !q.data ? (
        <ErrorBox message={errorMessage(q.error)} onRetry={() => { void q.refetch() }} />
      ) : items && items.length === 0 ? (
        <Empty
          icon="ban"
          title={t.abuse.noBlocks}
          sub={t.abuse.noBlocksSub}
          testID="blocks-empty"
        />
      ) : items ? (
        <>
          <ErrorBox message={err} />
          <Group>
            {items.map((c) => (
              <UserRow
                key={c.no}
                testID={`blocked-${c.no}`}
                card={c}
                actions={
                  <Button
                    small
                    variant="quiet"
                    testID={`unblock-${c.no}`}
                    label={t.abuse.unblock}
                    loading={busy === c.no}
                    disabled={busy !== null && busy !== c.no}
                    onPress={() => { void unblock(c.no) }}
                  />
                }
              />
            ))}
          </Group>
        </>
      ) : null}
    </Screen>
  )
}
