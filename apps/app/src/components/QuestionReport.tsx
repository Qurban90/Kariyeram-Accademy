/** Sual xətası bildirişi (FR-059): səbəb, istəyə bağlı qeyd, göndər. Test ekranında və səhvlərə baxışda ortaqdır. */
import { useEffect, useState } from 'react'
import { t } from '../i18n/az'
import { api, type ReportReason } from '../lib/api'
import { space } from '../theme'
import { Button, ErrorBox, Field, Group, SelectRow, Sheet } from './ui'
import { errorMessage } from '../lib/errorMsg'

const REASONS: ReportReason[] = ['wrong_answer', 'typo', 'unclear', 'outdated', 'other']

export function QuestionReportSheet({ question, visible, onClose, onSent }: {
  question: string | null; visible: boolean; onClose: () => void; onSent: () => void
}) {
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setReason(null); setNote(''); setErr(null); setBusy(false) }, [question])

  const send = async () => {
    if (!question) return
    if (!reason) { setErr(t.report.pick); return }
    setBusy(true); setErr(null)
    try {
      await api.reportQuestion(question, reason, note.trim() || undefined)
      setBusy(false); onSent()
    } catch (e) {
      setBusy(false); setErr(errorMessage(e))
    }
  }

  return (
    <Sheet testID="report-sheet" visible={visible} title={t.report.title} onClose={onClose}>
      <Group>
        {REASONS.map((r) => (
          <SelectRow key={r} testID={`report-${r}`} title={t.report.reasons[r]!} selected={reason === r}
            onPress={() => { setReason(r); setErr(null) }} />
        ))}
      </Group>
      <Field testID="report-note" label={t.report.note} placeholder={t.report.notePh} value={note} maxLength={500} multiline
        onChangeText={setNote} style={{ minHeight: 88, textAlignVertical: 'top', paddingTop: space.md }} />
      <ErrorBox message={err} />
      <Button testID="report-send" label={t.report.send} onPress={send} loading={busy} />
    </Sheet>
  )
}
