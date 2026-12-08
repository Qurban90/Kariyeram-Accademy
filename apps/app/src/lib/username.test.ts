import { describe, expect, it } from 'vitest'
import { RESERVED_USERNAMES, checkDisplayName, checkUsername, classifySearch, normalizeUsername } from './username'

describe('istifadəçi adının normallaşdırılması', () => {
  it('boşluq, öndəki @ atılır, kiçik hərf (server də kiçik hərflə saxlayır: Ali → ali)', () => {
    expect(normalizeUsername('  @Ali_99 ')).toBe('ali_99')
    expect(normalizeUsername('ALI')).toBe('ali')
  })
})

describe('format (SQL check ilə eyni nümunələr, bölmə 1.1)', () => {
  it('düzgün adlar', () => {
    for (const u of ['ali', 'a1b', 'aysel.m', 'aysel_m', 'a.b_c', 'x9z', 'abcdefghijklmnopqrst', '1ab', 'ab1']) {
      expect(checkUsername(u)).toEqual({ ok: true, username: u })
    }
  })
  it('normallaşdırılmış dəyər qaytarılır', () => {
    expect(checkUsername(' @Aysel.M ')).toEqual({ ok: true, username: 'aysel.m' })
  })
  it('uzunluq 3..20', () => {
    expect(checkUsername('ab')).toEqual({ ok: false, code: 'bad_username' })
    expect(checkUsername('a'.repeat(21))).toEqual({ ok: false, code: 'bad_username' })
    expect(checkUsername('')).toEqual({ ok: false, code: 'bad_username' })
  })
  it('başda və sonda nöqtə/alt xətt olmaz', () => {
    for (const u of ['.ali', '_ali', 'ali.', 'ali_']) expect(checkUsername(u)).toEqual({ ok: false, code: 'bad_username' })
  })
  it('ardıcıl iki nöqtə/alt xətt olmaz', () => {
    for (const u of ['a..b', 'a__b', 'a._b', 'a_.b']) expect(checkUsername(u)).toEqual({ ok: false, code: 'bad_username' })
  })
  it('ən azı bir hərf (yalnız rəqəm tələbə nömrəsi ilə qarışar)', () => {
    expect(checkUsername('12345')).toEqual({ ok: false, code: 'bad_username' })
    expect(checkUsername('1.2_3')).toEqual({ ok: false, code: 'bad_username' })
  })
  it('latın olmayan hərf, boşluq, tire, digər simvollar', () => {
    for (const u of ['əli', 'şahin', 'ali veli', 'ali-veli', 'ali!', 'али', 'ali@x']) {
      expect(checkUsername(u)).toEqual({ ok: false, code: 'bad_username' })
    }
  })
})

describe('qadağan adlar (klientin ilkin yoxlaması; son söz serverindir)', () => {
  it('tam siyahı', () => {
    for (const u of RESERVED_USERNAMES) {
      const r = checkUsername(u)
      // "me", "api" kimi qısa sözlər onsuz da formata uyğun gəlmir
      expect(r.ok).toBe(false)
    }
    for (const u of ['admin', 'karyeram', 'accademy', 'academy', 'support', 'destek', 'muellim', 'teacher', 'official', 'resmi', 'root', 'null', 'undefined', 'settings', 'profile', 'feed', 'www', 'info', 'help', 'system', 'staff', 'moderator', 'administrator', 'api']) {
      expect(checkUsername(u)).toEqual({ ok: false, code: u.length < 3 ? 'bad_username' : 'username_reserved' })
    }
  })
  it('alt sətirlər: karyeram, admin, moderator, support', () => {
    for (const u of ['karyeram_az', 'the.admin', 'moderator1', 'support_team', 'xkaryeramx', 'Admin99']) {
      expect(checkUsername(u)).toEqual({ ok: false, code: 'username_reserved' })
    }
  })
  it('bənzər, amma qadağan olmayan adlar keçir (kariyeram alt sətir deyil)', () => {
    expect(checkUsername('kariyeram')).toEqual({ ok: true, username: 'kariyeram' })
    expect(checkUsername('adm1n')).toEqual({ ok: true, username: 'adm1n' })
  })
})

describe('ad və soyad (display_name)', () => {
  it('2..80 simvol, kənar boşluqlar atılır', () => {
    expect(checkDisplayName('  Aysel Məmmədova ')).toEqual({ ok: true, name: 'Aysel Məmmədova' })
    expect(checkDisplayName('Al')).toEqual({ ok: true, name: 'Al' })
    expect(checkDisplayName(' A ')).toEqual({ ok: false, code: 'bad_displayName' })
    expect(checkDisplayName('a'.repeat(81))).toEqual({ ok: false, code: 'bad_displayName' })
    expect(checkDisplayName('a'.repeat(80))).toEqual({ ok: true, name: 'a'.repeat(80) })
  })
})

describe('axtarış sorğusu (bölmə 5.3: yalnız dəqiq nömrə və ya dəqiq istifadəçi adı)', () => {
  it('nömrə: öndəki # atılır', () => {
    expect(classifySearch('#104829')).toEqual({ kind: 'no', no: 104829 })
    expect(classifySearch(' 104829 ')).toEqual({ kind: 'no', no: 104829 })
    expect(classifySearch('9999999999')).toEqual({ kind: 'no', no: 9_999_999_999 })
  })
  it('istifadəçi adı: öndəki @ atılır, kiçik hərf', () => {
    expect(classifySearch('@Aysel.M')).toEqual({ kind: 'username', username: 'aysel.m' })
    expect(classifySearch('aysel_m')).toEqual({ kind: 'username', username: 'aysel_m' })
  })
  it('qalan hər şey bad_q (prefiks, ad parçası, boş, çox uzun)', () => {
    for (const q of ['', '   ', '#', '@', '0', '0123', '12345678901', 'ay', 'Aysel Məmmədova', 'a'.repeat(33), '#@ali', '1.5']) {
      expect(classifySearch(q)).toEqual({ kind: 'bad' })
    }
  })
  it('qadağan ad axtarışda formatca keçir (server tapmır, null qaytarır)', () => {
    expect(classifySearch('@admin')).toEqual({ kind: 'username', username: 'admin' })
  })
})
