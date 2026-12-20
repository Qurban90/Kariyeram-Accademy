/**
 * Sınağın son cavabı və bitirmə (D-202, saf qərar). "Bitir və nəticəyə bax" son sualdakı seçimi əvvəl göndərir, sonra
 * sessiyanı bağlayır. Göndəriş alınmasa sessiya bağlanmır: əks halda son sual səssizcə boş sayılardı.
 *
 * - uğur və ya `out_of_order` (cavab artıq qəbul olunub, təkrar göndəriş) → bitir, cavab sayılıb;
 * - `time_up` / `session_closed` (vaxt bitib, server cavabı qəbul etmir) → bitir, amma tələbəyə "son cavab sayılmadı";
 * - qalan xətalar (şəbəkə, vaxt aşımı, server) → bitirmə YOXDUR, ekran xəta və "Yenidən cəhd et" göstərir.
 */
import { ApiFailure } from './api'

export type FinalAnswerOutcome =
  | { next: 'finish'; counted: boolean }
  | { next: 'blocked'; error: ApiFailure }

export async function sendFinalAnswer(send: () => Promise<unknown>): Promise<FinalAnswerOutcome> {
  try {
    await send()
    return { next: 'finish', counted: true }
  } catch (e) {
    const f = e instanceof ApiFailure ? e : new ApiFailure('network', 0)
    if (f.code === 'out_of_order') return { next: 'finish', counted: true }
    if (f.code === 'time_up' || f.code === 'session_closed') return { next: 'finish', counted: false }
    return { next: 'blocked', error: f }
  }
}
