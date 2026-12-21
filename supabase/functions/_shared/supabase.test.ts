import { afterEach, describe, expect, it, vi } from 'vitest'
import { getUser, lookupUser, restDb, restStorage } from './supabase.ts'

afterEach(() => vi.unstubAllGlobals())

describe('restDb', () => {
  it('bağlantı qırılanda bir dəfə təkrar edir', async () => {
    const f = vi.fn()
      .mockRejectedValueOnce(new TypeError('connection reset'))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', f)
    expect(await restDb({ url: 'http://x', serviceKey: 'k' }).rpc('fn', {})).toEqual({ ok: true })
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('HTTP xətası və ikinci qırılma təkrar edilmir', async () => {
    const f = vi.fn().mockResolvedValue(new Response('boom', { status: 500 }))
    vi.stubGlobal('fetch', f)
    await expect(restDb({ url: 'http://x', serviceKey: 'k' }).rpc('fn', {})).rejects.toThrow(/500/)
    expect(f).toHaveBeenCalledTimes(1)
    const g = vi.fn().mockRejectedValue(new TypeError('down'))
    vi.stubGlobal('fetch', g)
    await expect(restDb({ url: 'http://x', serviceKey: 'k' }).rpc('fn', {})).rejects.toThrow(TypeError)
    expect(g).toHaveBeenCalledTimes(2)
  })
})

describe('lookupUser (Gate 3: hesab silmənin itən cavabı)', () => {
  const cfg = { url: 'http://x', serviceKey: 'k' }
  const res = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  it('GoTrue user_not_found (imza düzgün, istifadəçi yoxdur) → gone', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(403, { code: 403, error_code: 'user_not_found', msg: 'User from sub claim in JWT does not exist' })))
    expect(await lookupUser(cfg, 'a.b.c')).toEqual({ user: null, gone: true })
    expect(await getUser(cfg, 'a.b.c')).toBeNull()
  })
  it('köhnə GoTrue formatı (code sətir) də tanınır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(404, { code: 'user_not_found', message: 'User not found' })))
    expect((await lookupUser(cfg, 'a.b.c')).gone).toBe(true)
  })
  it('başqa rədd (müddət, imza, ləğv olunmuş sessiya, 5xx, zədəli gövdə) → gone: false', async () => {
    for (const r of [res(403, { error_code: 'bad_jwt' }), res(403, { error_code: 'session_not_found' }), res(401, { msg: 'invalid JWT' }),
                     res(500, { error_code: 'user_not_found' }), res(403, 'not json')]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(r))
      expect(await lookupUser(cfg, 'a.b.c')).toEqual({ user: null, gone: false })
    }
  })
  it('uğur: istifadəçi və aal', async () => {
    const payload = btoa(JSON.stringify({ aal: 'aal2' })).replace(/=+$/, '')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(200, { id: 'u1', banned_until: null, factors: [{ status: 'verified' }] })))
    expect(await lookupUser(cfg, `h.${payload}.s`)).toEqual({ user: { id: 'u1', bannedUntil: null, aal: 'aal2', hasMfa: true }, gone: false })
  })
})

describe('restStorage.head (D-112: yüklənmiş faylın başlanğıcı)', () => {
  const st = () => restStorage({ url: 'http://x', serviceKey: 'k' }, 'library')
  it('Range ilə ilk n bayt; ölçü Content-Range-dən', async () => {
    const f = vi.fn().mockResolvedValue(new Response(new Uint8Array([37, 80, 68, 70, 45]), { status: 206, headers: { 'content-range': 'bytes 0-4/52000' } }))
    vi.stubGlobal('fetch', f)
    expect(await st().head('inf/a b.pdf', 1024)).toEqual({ bytes: new Uint8Array([37, 80, 68, 70, 45]), size: 52000 })
    const [url, init] = f.mock.calls[0]!
    expect(url).toBe('http://x/storage/v1/object/library/inf/a%20b.pdf')
    expect(init.method).toBe('GET')
    expect(init.headers.range).toBe('bytes=0-1023')
  })
  it('server Range-i nəzərə almasa (200): yalnız n bayt oxunur, axın bağlanır; ölçü Content-Length-dən', async () => {
    let pulled = 0
    const chunk = new Uint8Array(4096).fill(7)
    const body = new ReadableStream<Uint8Array>({ pull(c) { pulled++; if (pulled > 1000) c.close(); else c.enqueue(chunk) } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200, headers: { 'content-length': String(4096 * 1000) } })))
    const r = await st().head('inf/a.pdf', 1024)
    expect(r!.bytes.byteLength).toBe(1024)
    expect(r!.size).toBe(4096 * 1000)
    expect(pulled).toBeLessThan(5) // 4 MB-ın hamısı oxunmadı
  })
  it('200: Range-siz kiçik fayl bütövlüklə; boş gövdə 0 bayt kimi qaytarılır (silmə qərarı library.ts-dədir)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([37, 80, 68, 70, 45, 49]), { status: 200, headers: { 'content-length': '6' } })))
    expect(await st().head('inf/a.pdf', 1024)).toEqual({ bytes: new Uint8Array([37, 80, 68, 70, 45, 49]), size: 6 })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })))
    expect(await st().head('inf/a.pdf', 1024)).toEqual({ bytes: new Uint8Array(0), size: null })
    // Sıxılmış gövdədə Content-Length faylın ölçüsü deyil.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([1]), { status: 200, headers: { 'content-length': '1', 'content-encoding': 'gzip' } })))
    expect((await st().head('inf/a.pdf', 1024))!.size).toBeNull()
  })
  it('206: yalnız 0-cı baytdan başlayan aralıq; ölçü "*" isə bilinmir; başqa aralıq və ya başlıqsız 206 xətadır', async () => {
    const res = (range: string | null) => new Response(new Uint8Array([1, 2, 3, 4, 5]), { status: 206, headers: range ? { 'content-range': range } : {} })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res('bytes 0-4/*')))
    expect(await st().head('inf/a.pdf', 1024)).toEqual({ bytes: new Uint8Array([1, 2, 3, 4, 5]), size: null })
    for (const range of ['bytes 100-1123/52000', 'bytes 1-5/52000', 'bytes */52000', 'garbage', null]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(range)))
      await expect(st().head('inf/a.pdf', 1024)).rejects.toThrow(/storage head: 206/)
    }
  })
  it('fayl yoxdur: 404 və köhnə Storage-in "not_found" gövdəli 400-ü → null; başqa 400 xətadır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })))
    expect(await st().head('inf/a.pdf', 1024)).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"statusCode":"404","error":"not_found","message":"Object not found"}', { status: 400 })))
    expect(await st().head('inf/a.pdf', 1024)).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"statusCode":"400","error":"InvalidKey","message":"Invalid key"}', { status: 400 })))
    await expect(st().head('inf/a.pdf', 1024)).rejects.toThrow(/storage head: 400/)
  })
  it('416 (boş fayl): 0 bayt, ölçü Content-Range-dən; 204 və 5xx xətadır ("0 bayt oxundu" sayılmır)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 416, headers: { 'content-range': 'bytes */0' } })))
    expect(await st().head('inf/a.pdf', 1024)).toEqual({ bytes: new Uint8Array(0), size: 0 })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 416 })))
    expect(await st().head('inf/a.pdf', 1024)).toEqual({ bytes: new Uint8Array(0), size: null })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    await expect(st().head('inf/a.pdf', 1024)).rejects.toThrow(/storage head: 204/)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('down', { status: 503 })))
    await expect(st().head('inf/a.pdf', 1024)).rejects.toThrow(/storage head: 503/)
  })
  it('gövdə ilişib qalsa timeout onu da kəsir (yalnız başlıqları yox)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: { signal: AbortSignal }) => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new Uint8Array([37, 80])) // 2 bayt gəlir, sonra heç nə
          init.signal.addEventListener('abort', () => c.error(new DOMException('The signal has been aborted', 'AbortError')))
        },
      })
      return new Response(body, { status: 206, headers: { 'content-range': 'bytes 0-1023/52000' } })
    }))
    const slow = restStorage({ url: 'http://x', serviceKey: 'k', timeoutMs: 30 }, 'library')
    await expect(slow.head('inf/a.pdf', 1024)).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('restStorage.referenced (D-112: istinad olunan fayl silinmir)', () => {
  const st = () => restStorage({ url: 'http://x', serviceKey: 'k' }, 'library')
  const P = 'informatika/3f2a9c1e-0b7d-4e5f-8a9b-0c1d2e3f4a5b.pdf'
  it('library_items-də storage_path = yol sorğusu (service_role); sətir var → true, yoxdur → false', async () => {
    const f = vi.fn().mockResolvedValue(new Response('[{"id":"n1"}]', { status: 200 }))
    vi.stubGlobal('fetch', f)
    expect(await st().referenced(P)).toBe(true)
    const [url, init] = f.mock.calls[0]!
    expect(url).toBe(`http://x/rest/v1/library_items?select=id&storage_path=eq.${encodeURIComponent(P)}&limit=1`)
    expect(init.method).toBe('GET')
    expect(init.headers.authorization).toBe('Bearer k')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('[]', { status: 200 })))
    expect(await st().referenced(P)).toBe(false)
  })
  it('bilinmirsə (HTTP xətası, gözlənilməz gövdə) xəta atır: çağıran silmir', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"message":"permission denied"}', { status: 401 })))
    await expect(st().referenced(P)).rejects.toThrow(/library_items lookup: 401/)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"id":"n1"}', { status: 200 })))
    await expect(st().referenced(P)).rejects.toThrow(/bad body/)
  })
})
