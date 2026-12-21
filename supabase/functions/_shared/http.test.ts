import { describe, expect, it } from 'vitest'
import { apiHeaders, bodyLimitFor, corsHeaders, fileHeaders, MAX_BODY, MAX_BODY_AVATAR, MAX_BODY_LIBRARY, readBody, SECURITY_HEADERS } from './http.ts'

const req = (body: string | null, headers: Record<string, string> = {}) =>
  new Request('https://x.example/api/answer', { method: 'POST', body, headers })

describe('gövdə limiti (bodyLimitFor)', () => {
  it('avatar 400 KB, konspekt 900 KB, qalan hamısı 64 KB (oxşar adlar və naməlum marşrut da)', () => {
    expect(MAX_BODY_AVATAR).toBe(400 * 1024)
    expect(bodyLimitFor('settings/avatar')).toBe(MAX_BODY_AVATAR)
    expect(bodyLimitFor('staff/library/add')).toBe(MAX_BODY_LIBRARY)
    for (const r of ['settings/avatar/remove', 'settings/profile', 'settings/avatarx', 'answer', '', 'settings/avatar/']) expect(bodyLimitFor(r), r).toBe(MAX_BODY)
  })
  it('avatar limiti 256 KB JPEG-in base64-ünü JSON ilə buraxır, 64 KB-lıq marşrut onu rədd edir', async () => {
    const body = JSON.stringify({ image: 'A'.repeat(Math.ceil(262144 / 3) * 4) })
    expect(await readBody(req(body), bodyLimitFor('settings/avatar'))).not.toBeNull()
    expect(await readBody(req(body), bodyLimitFor('settings/profile'))).toBeNull()
  })
})

describe('CORS', () => {
  it('APP_ORIGINS boşdursa ACAO ümumiyyətlə göndərilmir (native app)', () => {
    const h = corsHeaders('https://evil.example', [])
    expect(h['Access-Control-Allow-Origin']).toBeUndefined()
    expect(h['Access-Control-Allow-Methods']).toBe('POST, OPTIONS')
    expect(h.Vary).toBe('Origin')
  })
  it('icazəli origin əks olunur, naməlum origin üçün ACAO yoxdur', () => {
    const allowed = ['https://app.example.az']
    expect(corsHeaders('https://app.example.az', allowed)['Access-Control-Allow-Origin']).toBe('https://app.example.az')
    const h = corsHeaders('https://evil.example', allowed)
    expect(h['Access-Control-Allow-Origin']).toBeUndefined()
    expect(corsHeaders('', allowed)['Access-Control-Allow-Origin']).toBeUndefined()
  })
})

describe('gövdə limiti', () => {
  it('content-length limitdən böyükdürsə buferləmədən rədd edilir', async () => {
    const r = req('x', { 'content-length': String(MAX_BODY + 1) })
    expect(await readBody(r, MAX_BODY)).toBeNull()
  })
  it('yalan content-length: axın oxunarkən limit yenə işləyir', async () => {
    const big = 'a'.repeat(MAX_BODY + 100)
    const r = req(big, { 'content-length': '10' })
    expect(await readBody(r, MAX_BODY)).toBeNull()
  })
  it('limit daxilində gövdə tam oxunur (UTF-8 daxil)', async () => {
    const body = JSON.stringify({ code: 'ABCD-EFGH-JKLM', ad: 'Tələbə Əli' })
    expect(await readBody(req(body), MAX_BODY)).toBe(body)
    expect(await readBody(req(null), MAX_BODY)).toBe('')
  })
  it('çox hissəli axın da sayılır', async () => {
    const chunk = new Uint8Array(40 * 1024).fill(65)
    const stream = new ReadableStream<Uint8Array>({
      start(c) { c.enqueue(chunk); c.enqueue(chunk); c.enqueue(chunk); c.close() },
    })
    const r = new Request('https://x.example/api/staff/library/add', { method: 'POST', body: stream, duplex: 'half' } as RequestInit)
    expect(await readBody(r, 100 * 1024)).toBeNull() // 120 KB > 100 KB
  })
})

describe('təhlükəsizlik başlıqları (SECURITY_HEADERS)', () => {
  it('hər API cavabı: nosniff, çərçivə qadağası, referrer yox, keş yox', () => {
    expect(SECURITY_HEADERS).toEqual({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'cache-control': 'no-store',
    })
  })
  it('apiHeaders: JSON cavab, sorğu ID-si, CORS (icazəli origin) və bütün təhlükəsizlik başlıqları', () => {
    const h = apiHeaders('https://app.example', ['https://app.example'], 'rid-1')
    expect(h).toMatchObject({ ...SECURITY_HEADERS, 'content-type': 'application/json', 'x-request-id': 'rid-1', 'Access-Control-Allow-Origin': 'https://app.example' })
    const anon = apiHeaders('https://evil.example', ['https://app.example'], 'rid-2')
    expect(anon['Access-Control-Allow-Origin']).toBeUndefined()
    expect(anon).toMatchObject(SECURITY_HEADERS)
    // OPTIONS (preflight) və xəta cavabları eyni obyekti işlədir: Response-a düşəndə də başlıqlar qalır.
    const r = new Response(null, { headers: h })
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(r.headers.get(k)).toBe(v)
  })
  it('fileHeaders: PDF cavabı da nosniff/no-store saxlayır; fayl adı başlığı poza bilmir', () => {
    const base = apiHeaders('', [], 'rid-3')
    const h = fileHeaders(base, 'application/pdf', 'konspekt.pdf')
    expect(h).toMatchObject({ ...SECURITY_HEADERS, 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="konspekt.pdf"', 'x-request-id': 'rid-3' })
    expect(fileHeaders(base, 'application/pdf', 'a"; x=\r\nb.pdf')['content-disposition']).toBe('inline; filename="a___x___b.pdf"')
    expect(fileHeaders({ ...base, 'cache-control': 'public, max-age=60' }, 'application/pdf', 'k.pdf')['cache-control']).toBe('no-store')
  })
  it('SECURITY_HEADERS dəyişdirilə bilmir (dondurulub)', () => {
    expect(Object.isFrozen(SECURITY_HEADERS)).toBe(true)
  })
})
