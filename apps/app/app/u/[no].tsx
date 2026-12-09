/** Deep link yönləndirmə ekranı (`/u/[no]`, `karyeram://u/<no>`): nömrəni yoxlayıb profilə keçirir. */
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect } from 'react'
import { Loading, Screen } from '../../src/components/ui'
import { parseProfileNoParam } from '../../src/lib/qr'

export default function UserDeepLinkScreen() {
  const { no } = useLocalSearchParams<{ no?: string | string[] }>()
  const n = parseProfileNoParam(no)

  // Şəbəkə sorğusu göndərilmir: etibarlı nömrə profilə, qalan bütün hallar ana ekrana yönləndirilir.
  useEffect(() => {
    if (n !== null) {
      router.replace({ pathname: '/profile/[no]', params: { no: String(n) } })
    } else {
      router.replace('/')
    }
  }, [n])

  return (
    <Screen>
      <Loading />
    </Screen>
  )
}
