/** İstifadəçi münasibətindən UI qərarları (saf köməkçilər, native modul yoxdur). */
import { t } from '../i18n/az'
import { fmtDate } from './dates'
import type { Relation, RelationAction } from './social'

export type DockAction = 'request' | 'cancel' | 'accept' | 'decline' | 'unblock'
export type SheetAction = 'remove' | 'block'

/** relationActions(r) nəticəsini Dock və "Digər əməllər" vərəqinə bölür; 'report' hələlik atılır (P7). Sıra saxlanır. */
export function splitRelationActions(actions: readonly RelationAction[]): { dock: DockAction[]; sheet: SheetAction[] } {
  const dock: DockAction[] = []
  const sheet: SheetAction[] = []
  for (const a of actions) {
    switch (a) {
      case 'request':
      case 'cancel':
      case 'accept':
      case 'decline':
      case 'unblock':
        dock.push(a)
        break
      case 'remove':
      case 'block':
        sheet.push(a)
        break
      case 'report':
        break
    }
  }
  return { dock, sheet }
}

/** Axtarış nəticəsindəki nişan: friend→t.friends.badgeFriend, outgoing→t.friends.sent, incoming→t.friends.incoming, self→t.friends.badgeSelf, blocked_by_me→t.friends.badgeBlocked, none→null */
export function searchBadgeLabel(r: Relation): string | null {
  switch (r) {
    case 'friend':
      return t.friends.badgeFriend
    case 'outgoing':
      return t.friends.sent
    case 'incoming':
      return t.friends.incoming
    case 'self':
      return t.friends.badgeSelf
    case 'blocked_by_me':
      return t.friends.badgeBlocked
    case 'none':
      return null
  }
}

/** Profil başlığındakı əlaqə nişanı: friend→{ label: since ? t.friends.since(fmtDate(since)) : t.friends.badgeFriend, tone: 'gold', icon: 'users' }, outgoing→{ label: t.friends.sent, tone: 'neutral' }, incoming→{ label: t.friends.incoming, tone: 'gold' }, qalanları→null */
export function relationBadge(
  r: Relation,
  since: string | null,
): { label: string; tone: 'gold' | 'neutral'; icon?: 'users' } | null {
  switch (r) {
    case 'friend':
      return {
        label: since ? t.friends.since(fmtDate(since)) : t.friends.badgeFriend,
        tone: 'gold',
        icon: 'users',
      }
    case 'outgoing':
      return { label: t.friends.sent, tone: 'neutral' }
    case 'incoming':
      return { label: t.friends.incoming, tone: 'gold' }
    case 'none':
    case 'self':
    case 'blocked_by_me':
      return null
  }
}

/** Profilin gövdəsi: blocked_by_me→'blocked'; full→'full'; əks halda 'private' */
export function profileBody(p: { relation: Relation; full: boolean }): 'full' | 'private' | 'blocked' {
  if (p.relation === 'blocked_by_me') return 'blocked'
  if (p.full) return 'full'
  return 'private'
}
