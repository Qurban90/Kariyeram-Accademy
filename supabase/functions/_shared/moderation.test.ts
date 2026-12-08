import { describe, expect, it, vi } from 'vitest'
import { deleteAccount, sweepAvatarOrphans } from './account.ts'
import { statusFor } from './errors.ts'
import { mfaGate } from './mfa.ts'
import { dispatch, type Ctx } from './router.ts'
import type { AvatarStore } from './supabase.ts'

// Dalğa 3, S5: report, admin/moderation/*, admin/maintenance/avatars, account/delete (avatar, LiveKit, GoTrue sırası), ixrac.

const U = '11111111-1111-4111-8111-111111111111'
const P1 = 'a/0e8f2a7c-1b2d-4c3e-8f9a-0b1c2d3e4f50.jpg'
const P2 = 'a/11111111-2222-4333-8444-555555555555.jpg'

function store(fail = false) {
  const removed: string[] = []
  const s: AvatarStore = {
    put: vi.fn(async () => {}),
    remove: vi.fn(async (p: string) => { if (fail) throw new Error('storage down'); removed.push(p) }),
    publicUrl: (p: string) => `https://x.supabase.co/storage/v1/object/public/avatars/${p}`,
  }
  return { s, removed }
}

function ctx(rpc: (fn: string, args: Record<string, unknown>) => unknown, extra: Partial<Ctx> = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const order: string[] = []
  const deleteAuthUser = vi.fn(async () => { order.push('auth_delete') })
  const c: Ctx = {
    db: { async rpc(fn, args) { calls.push({ fn, args }); order.push(fn); return rpc(fn, args) as never } },
    userId: U, live: { cfg: null, rooms: null }, admin: { deleteAuthUser, setBan: vi.fn() }, log: vi.fn(), ...extra,
  }
  return { c, calls, order, deleteAuthUser }
}

describe('report', () => {
  it('sahələr RPC-yə; istifadəçi tokendən; qeyd trim olunur, boş qeyd null', async () => {
    const { c, calls } = ctx(() => ({ ok: true }))
    expect(await dispatch('report', c, { kind: 'comment', target: 42, reason: 'spam', note: '  pis söz  ', p_user: 'saxta' })).toEqual({ ok: true })
    expect(calls[0]).toEqual({ fn: 'content_report', args: { p_user: U, p_kind: 'comment', p_target: 42, p_reason: 'spam', p_note: 'pis söz' } })
    await dispatch('report', c, { kind: 'profile', target: 104829, reason: 'impersonation', note: '   ' })
    expect(calls[1]!.args).toMatchObject({ p_kind: 'profile', p_target: 104829, p_note: null })
    await dispatch('report', c, { kind: 'event', target: 7, reason: 'other' })
    expect(calls[2]!.args).toMatchObject({ p_kind: 'event', p_target: 7, p_note: null })
  })

  it('validasiya: növ, hədəf, səbəb, qeyd (kod nöqtəsi ilə 300)', async () => {
    const { c, calls } = ctx(() => ({ ok: true }))
    await expect(dispatch('report', c, { kind: 'user', target: 1, reason: 'spam' })).rejects.toMatchObject({ code: 'bad_kind', status: 400 })
    await expect(dispatch('report', c, { kind: 'comment', target: 0, reason: 'spam' })).rejects.toMatchObject({ code: 'bad_target' })
    await expect(dispatch('report', c, { kind: 'comment', target: '5', reason: 'spam' })).rejects.toMatchObject({ code: 'bad_target' })
    await expect(dispatch('report', c, { kind: 'comment', target: 1.5, reason: 'spam' })).rejects.toMatchObject({ code: 'bad_target' })
    await expect(dispatch('report', c, { kind: 'profile', target: 10_000_000_000, reason: 'spam' })).rejects.toMatchObject({ code: 'bad_target' })
    await expect(dispatch('report', c, { kind: 'comment', target: 1, reason: 'abuse' })).rejects.toMatchObject({ code: 'bad_reason' })
    await expect(dispatch('report', c, { kind: 'comment', target: 1, reason: 'spam', note: 'x'.repeat(301) })).rejects.toMatchObject({ code: 'bad_note' })
    await expect(dispatch('report', c, { kind: 'comment', target: 1, reason: 'spam', note: 5 })).rejects.toMatchObject({ code: 'bad_note' })
    expect(calls).toHaveLength(0)
    // 300 emoji = 300 kod nöqtəsi (JS length 600): qəbul olunur.
    await dispatch('report', c, { kind: 'comment', target: Number.MAX_SAFE_INTEGER, reason: 'spam', note: '😀'.repeat(300) })
    expect(calls).toHaveLength(1)
  })

  it('DB xətaları: not_found 404, self_target 400, rate_limited 429', async () => {
    for (const [code, status] of [['not_found', 404], ['self_target', 400], ['rate_limited', 429], ['consent_required', 403]] as const) {
      const { c } = ctx(() => ({ error: code }))
      await expect(dispatch('report', c, { kind: 'comment', target: 1, reason: 'spam' })).rejects.toMatchObject({ code, status })
    }
  })
})

describe('admin/moderation', () => {
  it('list: defolt open, before, avatar_path → avatar_url', async () => {
    const { c, calls } = ctx(() => ({ reports: [{ id: 3, target: { user_id: 'x', no: 5, name: 'A', username: null, avatar_path: P1 } }] }), { avatars: store().s })
    const r = await dispatch('admin/moderation/list', c, {}) as { reports: { target: Record<string, unknown> }[] }
    expect(calls[0]).toEqual({ fn: 'admin_moderation_list', args: { p_admin: U, p_status: 'open', p_before: null } })
    expect(r.reports[0]!.target.avatar_url).toBe(`https://x.supabase.co/storage/v1/object/public/avatars/${P1}`)
    expect(r.reports[0]!.target).not.toHaveProperty('avatar_path')
    await dispatch('admin/moderation/list', c, { status: 'closed', before: 99 })
    expect(calls[1]!.args).toEqual({ p_admin: U, p_status: 'closed', p_before: 99 })
    await expect(dispatch('admin/moderation/list', c, { status: 'all' })).rejects.toMatchObject({ code: 'bad_status' })
  })

  it('list/act: admin deyil → 403', async () => {
    const { c } = ctx(() => ({ error: 'forbidden' }))
    await expect(dispatch('admin/moderation/list', c, {})).rejects.toMatchObject({ code: 'forbidden', status: 403 })
    await expect(dispatch('admin/moderation/act', c, { report: 1, action: 'hide' })).rejects.toMatchObject({ code: 'forbidden', status: 403 })
  })

  it('act: validasiya; cavab yalnız {resolved}; clear_avatar köhnə faylı silir', async () => {
    const st = store()
    const { c, calls } = ctx(() => ({ resolved: 2, old_path: P1 }), { avatars: st.s })
    await expect(dispatch('admin/moderation/act', c, { report: 1, action: 'ban' })).rejects.toMatchObject({ code: 'bad_action' })
    await expect(dispatch('admin/moderation/act', c, { report: 0, action: 'hide' })).rejects.toMatchObject({ code: 'bad_report' })
    expect(calls).toHaveLength(0)
    expect(await dispatch('admin/moderation/act', c, { report: 9, action: 'clear_avatar' })).toEqual({ resolved: 2 })
    expect(calls[0]).toEqual({ fn: 'admin_moderation_act', args: { p_admin: U, p_report: 9, p_action: 'clear_avatar' } })
    expect(st.removed).toEqual([P1])
  })

  it('act: Storage xətası əməli ləğv etmir (DB həlledicidir), jurnal yazılır', async () => {
    const { c } = ctx(() => ({ resolved: 1, old_path: P1 }), { avatars: store(true).s })
    expect(await dispatch('admin/moderation/act', c, { report: 9, action: 'clear_avatar' })).toEqual({ resolved: 1 })
    expect(c.log).toHaveBeenCalledWith('avatar_remove_failed', expect.objectContaining({ why: 'moderation' }))
    const { c: c2 } = ctx(() => null)
    await expect(dispatch('admin/moderation/act', c2, { report: 9, action: 'hide' })).rejects.toMatchObject({ code: 'internal', status: 500 })
  })

  it('admin/moderation/* həmişə aal2 tələb edir', () => {
    expect(mfaGate('admin/moderation/list', { aal: 'aal1', hasMfa: false })?.code).toBe('mfa_required')
    expect(mfaGate('admin/moderation/act', { aal: 'aal1', hasMfa: true })?.code).toBe('mfa_required')
    expect(mfaGate('admin/maintenance/avatars', { aal: 'aal1', hasMfa: true })?.code).toBe('mfa_required')
    expect(mfaGate('admin/moderation/act', { aal: 'aal2', hasMfa: true })).toBeNull()
    expect(mfaGate('report', { aal: 'aal1', hasMfa: false })).toBeNull()
  })

  it('maintenance/avatars: yalnız admin; formatdan kənar yollar silinmir; uğursuzluqlar sayılır', async () => {
    const st = store()
    const { c } = ctx((fn) => fn === 'is_admin' ? true : { paths: [P1, 'b/kenar.jpg', 42, P2] }, { avatars: st.s })
    expect(await dispatch('admin/maintenance/avatars', c, {})).toEqual({ found: 2, removed: 2, failed: 0 })
    expect(st.removed).toEqual([P1, P2])
    const { c: c2, calls } = ctx(() => false, { avatars: st.s })
    await expect(dispatch('admin/maintenance/avatars', c2, {})).rejects.toMatchObject({ code: 'forbidden', status: 403 })
    expect(calls.map((x) => x.fn)).toEqual(['is_admin'])
    const log = vi.fn()
    const db = { async rpc() { return { paths: [P1] } as never } }
    expect(await sweepAvatarOrphans(db, store(true).s, log)).toEqual({ found: 1, removed: 0, failed: 1 })
    expect(log).toHaveBeenCalledWith('avatar_remove_failed', expect.objectContaining({ why: 'orphan_sweep' }))
  })
})

describe('account/delete (9.3)', () => {
  it('təsdiq sözü məcburidir, heç nəyə toxunulmur', async () => {
    const { c, calls, deleteAuthUser } = ctx(() => ({ ok: true }))
    await expect(dispatch('account/delete', c, { confirm: 'sil' })).rejects.toMatchObject({ code: 'confirm_required' })
    expect(calls).toHaveLength(0)
    expect(deleteAuthUser).not.toHaveBeenCalled()
  })

  it('sıra: DB hazırlığı (sətir) → avatar faylı → LiveKit → GoTrue → yetim süpürgə', async () => {
    const st = store()
    const removeParticipant = vi.fn(async () => {})
    const { c, order, deleteAuthUser } = ctx((fn) => fn === 'prepare_account_deletion' ? { ok: true, avatar_path: P1, rooms: ['ks_a'] } : { paths: [P2] },
      { avatars: st.s, live: { cfg: null, rooms: { removeParticipant } as never } })
    ;(st.s.remove as ReturnType<typeof vi.fn>).mockImplementation(async (p: string) => { order.push(`remove ${p}`); st.removed.push(p) })
    removeParticipant.mockImplementation(async () => { order.push('kick') })
    expect(await dispatch('account/delete', c, { confirm: 'SİL' })).toEqual({ deleted: true })
    expect(order).toEqual(['prepare_account_deletion', `remove ${P1}`, 'kick', 'auth_delete', 'avatar_orphans', `remove ${P2}`])
    expect(deleteAuthUser).toHaveBeenCalledWith(U)
    expect(removeParticipant).toHaveBeenCalledWith('ks_a', U)
  })

  it('Storage xətası silməni dayandırmır (fayl yetim qalır, jurnal)', async () => {
    const { c, deleteAuthUser } = ctx((fn) => fn === 'prepare_account_deletion' ? { ok: true, avatar_path: P1, rooms: [] } : { paths: [] }, { avatars: store(true).s })
    expect(await dispatch('account/delete', c, { confirm: 'SİL' })).toEqual({ deleted: true })
    expect(deleteAuthUser).toHaveBeenCalledOnce()
    expect(c.log).toHaveBeenCalledWith('avatar_remove_failed', expect.objectContaining({ why: 'account_delete' }))
  })

  it('Storage konfiqurasiya olunmayıb: silmə davam edir, yetim jurnalda', async () => {
    const { c, deleteAuthUser } = ctx(() => ({ ok: true, avatar_path: P1, rooms: [] }))
    expect(await dispatch('account/delete', c, { confirm: 'SİL' })).toEqual({ deleted: true })
    expect(deleteAuthUser).toHaveBeenCalledOnce()
    expect(c.log).toHaveBeenCalledWith('avatar_orphan', { why: 'storage_not_configured' })
  })

  it('yetim süpürgənin və LiveKit-in xətası cavabı pozmur', async () => {
    const removeParticipant = vi.fn(async () => { throw new Error('lk down') })
    const { c } = ctx((fn) => { if (fn === 'avatar_orphans') throw new Error('db down'); return { ok: true, avatar_path: null, rooms: ['r'] } },
      { avatars: store().s, live: { cfg: null, rooms: { removeParticipant } as never } })
    expect(await dispatch('account/delete', c, { confirm: 'SİL' })).toEqual({ deleted: true })
    expect(c.log).toHaveBeenCalledWith('account_delete_kick_failed', { failed: 1 })
    expect(c.log).toHaveBeenCalledWith('avatar_sweep_failed', expect.anything())
  })

  it('GoTrue xətası: cavab xətadır (klient təkrar edir), DB hazırlığı artıq edilib', async () => {
    const { c, deleteAuthUser } = ctx(() => ({ ok: true, avatar_path: null, rooms: [] }))
    deleteAuthUser.mockRejectedValueOnce(new Error('auth delete: 500'))
    await expect(dispatch('account/delete', c, { confirm: 'SİL' })).rejects.toThrow('auth delete: 500')
  })

  it('DB rəddi (yeganə admin, profil yoxdur): GoTrue-ya toxunulmur', async () => {
    for (const [code, status] of [['last_admin', 409], ['no_profile', 404]] as const) {
      const { c, deleteAuthUser } = ctx(() => ({ error: code }))
      await expect(dispatch('account/delete', c, { confirm: 'SİL' })).rejects.toMatchObject({ code, status })
      expect(deleteAuthUser).not.toHaveBeenCalled()
    }
    const { c, deleteAuthUser } = ctx(() => null)
    await expect(deleteAccount(c.db, c.admin, U, 'SİL')).rejects.toMatchObject({ code: 'internal', status: 500 })
    expect(deleteAuthUser).not.toHaveBeenCalled()
  })

  it('MFA qoşmuş hesab (staff) yalnız aal2 ilə silinir; tələbə üçün dəyişiklik yoxdur', () => {
    expect(mfaGate('account/delete', { aal: 'aal1', hasMfa: true })?.code).toBe('mfa_required')
    expect(mfaGate('account/delete', { aal: 'aal2', hasMfa: true })).toBeNull()
    expect(mfaGate('account/delete', { aal: 'aal1', hasMfa: false })).toBeNull()
    expect(mfaGate('account/export', { aal: 'aal1', hasMfa: true })).toBeNull()
    expect(statusFor('last_admin')).toBe(409)
  })
})

describe('account/export (v2)', () => {
  it('öz avatar yolu ictimai ünvana çevrilir', async () => {
    const { c, calls } = ctx(() => ({ profile: { display_name: 'A', avatar_path: P1 }, friends: [{ no: 5 }] }), { avatars: store().s })
    const r = await dispatch('account/export', c, {}) as { profile: Record<string, unknown> }
    expect(calls[0]).toEqual({ fn: 'export_my_data', args: { p_user: U } })
    expect(r.profile.avatar_url).toBe(`https://x.supabase.co/storage/v1/object/public/avatars/${P1}`)
    expect(r.profile).not.toHaveProperty('avatar_path')
  })
})

describe('S3–S4 rəyi: yeni DB kodları Edge-də düzgün statusla', () => {
  it('bad_chars, bad_clientId, name_mixed_script → 400; feed/comment rəddi ötürülür', async () => {
    for (const code of ['bad_chars', 'bad_clientId', 'name_mixed_script']) expect(statusFor(code)).toBe(400)
    const { c } = ctx(() => ({ error: 'bad_chars' }))
    await expect(dispatch('feed/comment', c, { event: 1, body: 'salam‮malas', clientId: U })).rejects.toMatchObject({ code: 'bad_chars', status: 400 })
  })
})
