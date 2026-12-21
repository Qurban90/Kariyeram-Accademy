/**
 * Yuxarı təhlükəsiz sahəni (status paneli, kəsik) oflayn zolağı götürübmü (D-303, `OfflineBanner`).
 *
 * Niyə kontekst: native `SafeAreaView` boşluğu React kontekstindən yox, ən yaxın native provayderdən (kökdə, y = 0)
 * oxuyur. Zolaq görünəndə ekran onsuz da aşağı itələnib; ekran yuxarı boşluğu yenə əlavə etsə status paneli
 * hündürlüyündə boş zolaq qalardı. Ona görə ekran (`Screen`, canlı dərs) bu bayraq `true` olanda `top` kənarını
 * atır. Modal/örtük (`Sheet`, `CoachMark`) ayrı pəncərədədir: həmişə real boşluğu götürür, bu bayrağa baxmır.
 *
 * Ayrıca modul: `ui.tsx` zolağın asılılıqlarını (config, yoxlama sorğusu) yükləməsin.
 */
import { createContext, useContext } from 'react'
import type { Edge } from 'react-native-safe-area-context'

export const TopInsetTakenContext = createContext(false)

/** `true` yalnız zolaq görünəndə (və bu ekran zolağın altındadır). Zolaqdan kənarda (xəta ekranı) həmişə `false`. */
export function useTopInsetTaken(): boolean {
  return useContext(TopInsetTakenContext)
}

/**
 * Sabit kənar massivləri. Kimlik (identity) dəyişməməlidir: `SafeAreaView` `useMemo([edges])` işlədir və yeni massiv
 * hər render-də native `setEdges` → Fabric vəziyyət yeniləməsi deməkdir (məs. sınaq taymerinin hər saniyəsində).
 */
export const ALL_EDGES: readonly Edge[] = Object.freeze(['top', 'left', 'right', 'bottom'] as const)
/** Tab ekranı və ya öz alt zolağı olan ekran: alt kənarı tab paneli/ekran özü tutur. */
export const NO_BOTTOM_EDGES: readonly Edge[] = Object.freeze(['top', 'left', 'right'] as const)
const ALL_BELOW: readonly Edge[] = Object.freeze(['left', 'right', 'bottom'] as const)
const NO_BOTTOM_BELOW: readonly Edge[] = Object.freeze(['left', 'right'] as const)

/**
 * `SafeAreaView` kənarları: zolaq yuxarını götürübsə `top` atılır (saf). Yuxarıdakı sabitlər verilsə nəticə də sabit
 * massivdir (eyni kimlik); başqa massiv verilsə (ehtiyat) zolaq yoxdursa elə o, varsa yeni süzülmüş massiv qayıdır.
 */
export function edgesBelowBanner(taken: boolean, edges: readonly Edge[] = ALL_EDGES): readonly Edge[] {
  if (!taken) return edges
  if (edges === ALL_EDGES) return ALL_BELOW
  if (edges === NO_BOTTOM_EDGES) return NO_BOTTOM_BELOW
  return edges.filter((e) => e !== 'top')
}
