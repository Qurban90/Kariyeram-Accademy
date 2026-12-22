/** Səsli dərs: telefonda tətbiqin içində (WebView), vebdə yeni vərəqdə (`LessonView.native.tsx` / `LessonView.tsx`). */
import { useLocalSearchParams } from 'expo-router'
import { LessonView } from '../../src/components/LessonView'
import { ErrorBox, RoomTheme, Screen } from '../../src/components/ui'
import { errors, t } from '../../src/i18n/az'
import { isLessonId } from '../../src/lib/voicedLesson'

export default function Lesson() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>()
  const name = typeof title === 'string' && title ? title : t.lesson.title
  return (
    <RoomTheme>
      {isLessonId(id) ? <LessonView key={id} id={id} title={name} /> : (
        <Screen back title={t.lesson.title}><ErrorBox message={errors.lesson_not_found} /></Screen>
      )}
    </RoomTheme>
  )
}
