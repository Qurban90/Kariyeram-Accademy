/**
 * Səsli dərs, veb: dərs saytı çərçivədə açılmır, ona görə yeni vərəqdə açılır. Adətən fənn otağındakı sətir vərəqi dərhal açır;
 * bu ekran birbaşa ünvanla gələndə görünür.
 */
import { P, Button, ErrorBox, Screen } from './ui'
import { t } from '../i18n/az'
import { useLessonTab } from '../lib/lessonTab'

export function LessonView({ id, title }: { id: string; title: string }) {
  const tab = useLessonTab()
  return (
    <Screen back title={title}>
      <P dim>{t.lesson.webNote}</P>
      <ErrorBox message={tab.error} />
      <Button testID="lesson-open" icon="volume" label={t.lesson.openTab} loading={tab.busy} onPress={() => { void tab.open(id) }} />
    </Screen>
  )
}
