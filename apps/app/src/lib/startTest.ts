/** Testi başladıb test ekranına keçir. `from`: nəticədən sonra tələbənin qayıdacağı yer. */
import { router } from 'expo-router'
import { api, type Mode } from './api'

export type TestOrigin = 'home' | 'review' | 'room' | 'exam'

export async function startTest(b: { subject: string; mode: Mode; topicIds?: string[]; size?: number }, from: TestOrigin): Promise<void> {
  const r = await api.start(b)
  // Tək mövzulu testdə mövzu ötürülür: başlıqda adı və səhv cavabda həmin mövzunun konspekti göstərilir.
  const topic = b.topicIds?.length === 1 ? b.topicIds[0]! : ''
  router.push({ pathname: '/test/[session]', params: { session: r.session_id, subject: b.subject, from, topic } })
}
