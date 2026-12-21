/**
 * Profil yükləməsinin köhnəlməsi qoruyucusu (saf, `auth.tsx`). Yükləmə gedərkən istifadəçi çıxış edə və ya başqa
 * hesaba keçə bilər (oflayn → onlayn keçidində avtomatik yenidən yükləmə ilə bu ehtimal artır). O zaman gec gələn
 * nəticə yazılmamalıdır: köhnə profil çıxış vəziyyətinə düşər, çıxışdan sonra "profil yüklənmədi" xətası qalar, ya
 * da `!data` qolu (RLS yeni tokenlə boş qaytarır) YENİ istifadəçini çıxışa salar.
 *
 * Nəsil (`gen`) yalnız aktiv istifadəçi dəyişəndə və ya çıxışda artır: eyni istifadəçinin paralel yükləmələri
 * (məs. açılış + SIGNED_IN) əvvəlki kimi hər ikisi tətbiq olunur, yəni yarışsız yolun davranışı dəyişmir.
 */
export type ProfileLoadTicket = { gen: number; userId: string }

export function createProfileLoadGuard() {
  let gen = 0
  let user: string | null = null
  return {
    /** Aktiv istifadəçi (hər `setSession` ilə sinxron). Dəyişibsə gedən yükləmələr köhnəlir. */
    setUser(id: string | null): void {
      if (id === user) return
      user = id
      gen++
    },
    /** Çıxış: gedən bütün yükləmələr köhnəlir. */
    invalidate(): void { gen++ },
    begin(userId: string): ProfileLoadTicket { return { gen, userId } },
    /** Nəticə hələ yazıla bilərmi: arada çıxış olmayıb və aktiv istifadəçi eynidir. */
    isCurrent(t: ProfileLoadTicket): boolean { return t.gen === gen && t.userId === user },
  }
}

export type ProfileLoadGuard = ReturnType<typeof createProfileLoadGuard>
