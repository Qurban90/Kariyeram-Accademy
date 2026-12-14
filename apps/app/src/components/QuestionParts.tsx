/**
 * Test ekranı və qonaq mini testi üçün ortaq sual hissələri:
 * cavab variantları siyahısı, rəy qutusu və ortaq stillər.
 */
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from './Text'
import { Icon, P, usePalette, useSheet } from './ui'
import { t } from '../i18n/az'
import { font, radius, space, type Palette } from '../theme'

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

export const makeQuestionStyles = (colors: Palette) => StyleSheet.create({
  stem: { color: colors.ivory, fontSize: 19, lineHeight: 28, fontWeight: '600' },
  opt: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, minHeight: 56, padding: space.md + 2, borderRadius: radius.md + 2, borderWidth: 1.5 },
  verdict: { fontSize: font.small, fontWeight: '700' },
  letter: { width: 32, height: 32, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.night, alignItems: 'center', justifyContent: 'center' },
  letterTxt: { color: colors.ivoryDim, fontWeight: '600' },
  optTxt: { color: colors.ivory, fontSize: font.body, lineHeight: 23, paddingTop: 4 },
  optExp: { color: colors.ivoryDim, fontSize: font.small, lineHeight: 20 },
  feedback: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.sm, backgroundColor: colors.surface },
  fbTitle: { fontSize: 19, fontFamily: font.serif },
})

export function AnswerOptions({ options, chosen, locked, result, onPick, idPrefix = 'opt-' }: {
  options: string[]
  chosen: number | null
  locked: boolean
  result?: { correctIndex: number; explanations?: (string | null)[] }
  onPick: (i: number) => void
  idPrefix?: string
}) {
  const colors = usePalette()
  const st = useSheet(makeQuestionStyles)
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
      {options.map((o, i) => {
        const isChosen = chosen === i
        // Nəticə rənglə yanaşı işarə və yazı ilə də göstərilir (WCAG 1.4.1: yalnız rəngə bağlı məlumat olmaz).
        const right = result ? i === result.correctIndex : false
        const wrong = result ? isChosen && !right : false
        let border: string = colors.line, bg: string = colors.surface
        if (right) { border = colors.ok; bg = colors.okWash }
        else if (wrong) { border = colors.bad; bg = colors.badWash }
        else if (isChosen) { border = colors.ivory; bg = colors.soft }
        const oe = result ? result.explanations?.[i] : undefined
        const verdict = right ? (isChosen ? `${t.test.rightAnswer}, ${t.test.yourAnswer.toLocaleLowerCase('az')}` : t.test.rightAnswer) : wrong ? t.test.yourAnswer : null
        return (
          <Pressable key={i} testID={`${idPrefix}${i}`} accessibilityRole="radio" aria-checked={isChosen} aria-disabled={locked}
            accessibilityLabel={verdict ? `${LETTERS[i]}. ${o}. ${verdict}` : `${LETTERS[i]}. ${o}`}
            onPress={locked ? undefined : () => onPick(i)}
            style={[st.opt, { borderColor: border, backgroundColor: bg }, (right || wrong) && { borderWidth: 2 }]}>
            {right || wrong ? (
              <View style={[st.letter, { backgroundColor: right ? colors.ok : colors.bad, borderColor: right ? colors.ok : colors.bad }]}>
                <Icon name={right ? 'check' : 'x'} size={18} color={colors.surfaceTop} strokeWidth={2.6} />
              </View>
            ) : (
              <View style={[st.letter, isChosen && { backgroundColor: colors.btn, borderColor: colors.btn }]}><Text style={[st.letterTxt, isChosen && { color: colors.accent }]}>{LETTERS[i]}</Text></View>
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={st.optTxt} selectable={false}>{right || wrong ? `${LETTERS[i]}. ${o}` : o}</Text>
              {verdict ? <Text testID={right ? 'verdict-right' : 'verdict-wrong'} style={[st.verdict, { color: right ? colors.ok : colors.bad }]}>{verdict}</Text> : null}
              {oe ? <Text style={st.optExp}>{oe}</Text> : null}
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

export function AnswerFeedback({ correct, blank, explanation, lawRef, testID = 'feedback' }: {
  correct: boolean
  blank: boolean
  explanation: string | null
  lawRef?: string | null
  testID?: string
}) {
  const colors = usePalette()
  const st = useSheet(makeQuestionStyles)
  return (
    <View style={[st.feedback, { borderColor: correct ? colors.ok : colors.line, backgroundColor: correct ? colors.okWash : colors.surface }]} accessibilityLiveRegion="polite" testID={testID}>
      <Text style={[st.fbTitle, { color: correct ? colors.ok : blank ? colors.warn : colors.bad }]}>
        {correct ? t.test.correct : blank ? t.test.blank : t.test.wrong}
      </Text>
      {explanation ? <P><Text style={{ fontWeight: '700' }}>{t.test.explanation}: </Text>{explanation}</P> : null}
      {lawRef ? <P dim small>{t.test.lawRef}: {lawRef}</P> : null}
    </View>
  )
}
