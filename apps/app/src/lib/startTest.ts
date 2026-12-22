/** Testi başladıb test ekranına keçir. `from`: nəticədən sonra tələbənin qayıdacağı yer. */
import { router } from 'expo-router'
import { api } from './api'
import { rememberPick, testParams, type StartBody } from './mix'

export type TestOrigin = 'home' | 'review' | 'room' | 'exam' | 'mix'

/** `replace`: nəticə ekranından yeni test (geri düyməsi köhnə nəticəyə qayıtmır). */
export async function startTest(b: StartBody, from: TestOrigin | '', opts: { replace?: boolean } = {}): Promise<void> {
  const r = await api.start(b)
  // Seçilmiş mövzular nəticədəki "yenidən" üçün yadda saxlanır (bir və ya bir neçə fənn).
  if (b.mode === 'mixed' && b.topicIds?.length) rememberPick(r.session_id, { topicIds: b.topicIds, size: b.size ?? r.total })
  // Tək mövzulu testdə mövzu ötürülür: başlıqda adı və səhv cavabda həmin mövzunun konspekti göstərilir.
  const to = { pathname: '/test/[session]', params: testParams(b, r, from) } as const
  if (opts.replace) router.replace(to)
  else router.push(to)
}
