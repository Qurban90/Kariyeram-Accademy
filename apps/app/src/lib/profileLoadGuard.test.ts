import { describe, expect, it } from 'vitest'
import { createProfileLoadGuard } from './profileLoadGuard'

describe('profil yükləməsinin köhnəlməsi (təkrar rəy 2)', () => {
  it('yarışsız yol: aktiv istifadəçinin yükləməsi yazılır', () => {
    const g = createProfileLoadGuard()
    g.setUser('A')
    const t = g.begin('A')
    expect(g.isCurrent(t)).toBe(true)
  })
  it('eyni istifadəçinin paralel yükləmələri (açılış + SIGNED_IN) hər ikisi yazılır: davranış dəyişməyib', () => {
    const g = createProfileLoadGuard()
    g.setUser('A')
    const t1 = g.begin('A')
    const t2 = g.begin('A')
    g.setUser('A') // TOKEN_REFRESHED: eyni istifadəçi
    expect(g.isCurrent(t1)).toBe(true)
    expect(g.isCurrent(t2)).toBe(true)
  })
  it('yükləmə gedərkən çıxış: nəticə (o cümlədən "profil yoxdur → çıxış" qolu) atılır', () => {
    const g = createProfileLoadGuard()
    g.setUser('A')
    const t = g.begin('A')
    g.setUser(null)
    expect(g.isCurrent(t)).toBe(false)
  })
  it('yükləmə gedərkən başqa hesaba keçid: köhnə nəticə yeni istifadəçini çıxışa salmır', () => {
    const g = createProfileLoadGuard()
    g.setUser('A')
    const tA = g.begin('A')
    g.setUser(null)
    g.setUser('B')
    expect(g.isCurrent(tA)).toBe(false)
    expect(g.isCurrent(g.begin('B'))).toBe(true)
  })
  it('A → çıxış → yenə A: çıxışdan əvvəl başlayan yükləmə yenə atılır (nəsil fərqlidir)', () => {
    const g = createProfileLoadGuard()
    g.setUser('A')
    const t = g.begin('A')
    g.setUser(null)
    g.setUser('A')
    expect(g.isCurrent(t)).toBe(false)
  })
  it('signOut(): invalidate gedən yükləməni köhnəldir; köhnə sessiya ilə başlayan yükləmə (ref gecikməsi) yazılmır', () => {
    const g = createProfileLoadGuard()
    g.setUser('A')
    const t = g.begin('A')
    g.invalidate()
    expect(g.isCurrent(t)).toBe(false)
    g.setUser('B')
    expect(g.isCurrent(g.begin('A'))).toBe(false)
  })
})
