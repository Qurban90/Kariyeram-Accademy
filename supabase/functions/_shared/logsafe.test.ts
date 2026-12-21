import { describe, expect, it } from 'vitest'
import { describeError, maskSecrets } from './logsafe.ts'

describe('jurnal təmizləyicisi (D-1002)', () => {
  it('Postgres təkrar açar təfərrüatı: sütun adı qalır, dəyər gizlənir', () => {
    const body = '{"code":"23505","details":"Key (email)=(ali.veli@mail.az) already exists.","hint":null,"message":"duplicate key value violates unique constraint \\"profiles_email_key\\""}'
    const d = describeError(new Error(`rpc set_email: 409 ${body}`))
    expect(d.errName).toBe('Error')
    expect(d.errCode).toBe('23505')
    expect(d.err).toContain('Key (email)=(***) already exists')
    expect(d.err).toContain('rpc set_email: 409')
    expect(d.err).toContain('profiles_email_key')
    expect(d.err).not.toContain('ali.veli')
  })
  it('çox sütunlu açar və mötərizəli dəyər', () => {
    expect(maskSecrets('Key (user_id, day)=(11111111-1111-1111-1111-111111111111, 2026-12-20) already exists'))
      .toBe('Key (user_id, day)=(***) already exists')
    expect(maskSecrets('Key (name)=(Ali (müəllim)) is not present in table "x"')).toBe('Key (name)=(***) is not present in table "x"')
  })
  it('e-poçt, telefon, UUID, uzun rəqəm və JWT maskalanır', () => {
    expect(maskSecrets('user a.b+c@example.co.uk failed')).toBe('user <email> failed')
    expect(maskSecrets('phone +994 50 123 45 67 bad')).toBe('phone <num> bad')
    expect(maskSecrets('phone 994501234567 bad')).toBe('phone <num> bad')
    expect(maskSecrets('target 3f2a9c1e-0b7d-4e5f-8a9b-0c1d2e3f4a5b')).toBe('target <uuid>')
    expect(maskSecrets('card 4111111111111111')).toBe('card <num>')
    expect(maskSecrets('token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.sig-part_1 end')).toBe('token <jwt> end')
  })
  it('xəta tapmaq üçün lazım olanlar qalır: status, SQLSTATE, funksiya adı, il, qısa rəqəm', () => {
    expect(maskSecrets('rpc submit_answer: 500 timeout after 8000 ms (2026)')).toBe('rpc submit_answer: 500 timeout after 8000 ms (2026)')
    expect(maskSecrets('storage head: 503')).toBe('storage head: 503')
  })
  it('yuxarıda kəsilmiş mətn: bağlanmayan Key dəyəri, yarımçıq JWT, e-poçt və UUID sonda', () => {
    expect(maskSecrets('rpc set_email: 409 {"details":"Key (email)=(ali.veli@mai')).toBe('rpc set_email: 409 {"details":"Key (email)=(***')
    expect(maskSecrets('Key (name)=(Ali (müəllim')).toBe('Key (name)=(***')
    expect(maskSecrets('a Key (x)=(1) b, Key (name)=(Vəli Əli')).toBe('a Key (x)=(***) b, Key (name)=(***')
    expect(maskSecrets('Failing row contains (11111111-1111-1111-1111-111111111111, Vəli Əliyev, x) violates')).toBe('Failing row contains (***) violates')
    expect(maskSecrets('Failing row contains (Vəli Əliyev, 0')).toBe('Failing row contains (***')
    expect(maskSecrets('bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4')).toBe('bearer <jwt>')
    expect(maskSecrets('bearer eyJhbGciOiJIUzI1NiJ9')).toBe('bearer <jwt>')
    expect(maskSecrets('to ali.veli@mail.a')).toBe('to <email>')
    expect(maskSecrets('user 3f2a9c1e-0b7d-4e5f-8a')).toBe('user <uuid>')
    // restDb mətni 200 simvola kəsir, describeError də bunu görür
    const body = '{"code":"23505","details":"Key (email)=(ali.veli@mail.az) already exists."}'
    const cut = `rpc set_email: 409 ${body}`.slice(0, 60)
    const d = describeError(new Error(cut))
    expect(d.err).not.toContain('ali')
    expect(d.errCode).toBe('23505')
  })
  it('yerli telefon formatları və boşluqlu kart nömrəsi maskalanır', () => {
    expect(maskSecrets('phone 050 123 45 67 bad')).toBe('phone <num> bad')
    expect(maskSecrets('phone (050) 123-45-67 bad')).toBe('phone <num> bad')
    expect(maskSecrets('phone 050-123-45-67, (50) 123 45 67, 0501234567')).toBe('phone <num>, <num>, <num>')
    expect(maskSecrets('phone 994 50 123 45 67 bad')).toBe('phone <num> bad')
    expect(maskSecrets('landline 012 345 67 89.')).toBe('landline <num>.')
    expect(maskSecrets('card 4111 1111 1111 1111 x')).toBe('card <num> x')
    expect(maskSecrets('card 4111-1111-1111-1111')).toBe('card <num>')
  })
  it('artıq maskalanmır: tarix, vaxt, IP, port, aralıq, qısa ədədlər', () => {
    for (const s of ['at 2026-12-20 10:00:00+04, year (2026)', 'host 192.168.10.20:54329', 'storage head: 206 bad range bytes 0-1023/52000',
      'rpc fn: 409 23505 retry 3 of 5', 'took 120 ms, 45 rows', 'v1.2.3 build 12']) {
      expect(maskSecrets(s)).toBe(s)
    }
  })
  it('nəhəng mətn: əvvəl kəsilir, sonra maskalanır (sürətli)', () => {
    const huge = `${'a.'.repeat(500_000)}x`
    const t0 = Date.now()
    const d = describeError(new Error(huge))
    expect(Date.now() - t0).toBeLessThan(1000)
    expect(d.err).toHaveLength(300)
    const tail = describeError(new Error(`${'x'.repeat(5000)} ali.veli@mail.az`))
    expect(tail.err).not.toContain('ali')
  })
  it('xəta olmayan dəyər, Deno/DOM xəta kodu, uzunluq həddi', () => {
    expect(describeError('boom 12345678')).toEqual({ errName: 'string', err: 'boom <num>' })
    const abort = Object.assign(new Error('The signal has been aborted'), { name: 'AbortError', code: 20 })
    expect(describeError(abort)).toEqual({ errName: 'AbortError', errCode: '20', err: 'The signal has been aborted' })
    const conn = Object.assign(new TypeError('error sending request'), { code: 'ECONNRESET' })
    expect(describeError(conn)).toMatchObject({ errName: 'TypeError', errCode: 'ECONNRESET' })
    expect(describeError(new Error('x'.repeat(1000))).err).toHaveLength(300)
    expect(describeError(null)).toEqual({ errName: 'object', err: 'null' })
  })
})
