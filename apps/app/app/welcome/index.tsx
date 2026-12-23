/** İlk açılış (ADR 0019): sual anketi yoxdur, açılış videosundan sonra birbaşa mini test açılır. Ünvan köhnə keçidlər üçün qalır. */
import { Redirect } from 'expo-router'

export default function Welcome() {
  return <Redirect href="/welcome/test" />
}
