/**
 * Oxu zalı (canlı dərs). Müəllim (host) səhnədə/lövhədə: kamera və ya ekran paylaşma.
 * Tələbələr partalarda (oturacaq nömrəsi serverdə verilir). Əl qaldırma, söz vermə, "yalnız host danışır", chat.
 * Bütün icazələr serverdə dəyişir (Edge API → DB → LiveKit); klient yalnız göstərir.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native'
import { Text } from '../../src/components/Text'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ReportSheet } from '../../src/components/ReportSheet'
import { edgesBelowBanner, useTopInsetTaken } from '../../src/components/topInset'
import { Button, ErrorBox, Group, HoldButton, Icon, ListRow, Loading, P, Sheet, type IconName } from '../../src/components/ui'
import { config } from '../../src/config'
import { t } from '../../src/i18n/az'
import { deskCount, initials, isHostRole, seatMap } from '../../src/live/model'
import { supportsScreenShare } from '../../src/live/platform'
import { useLiveRoom, type Peer } from '../../src/live/useLiveRoom'
import { VideoTile } from '../../src/live/VideoTile'
import { api, type Hand, type LiveJoin } from '../../src/lib/api'
import { useAuth } from '../../src/lib/auth'
import { supabase } from '../../src/lib/supabase'
import { colors, font, radius, space, touch } from '../../src/theme'
import { dbFailure, errorMessage } from '../../src/lib/errorMsg'


interface ChatMsg { id: number; user_id: string | null; body: string; created_at: string }

export default function LiveRoom() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { session: auth } = useAuth()
  const me = auth?.user.id
  const qc = useQueryClient()
  const lk = useLiveRoom()
  const { width } = useWindowDimensions()
  const wide = width >= 900
  // Oflayn zolağı görünəndə yuxarı təhlükəsiz sahəni o tutur (D-303): ekran onu ikinci dəfə əlavə etmir.
  const edges = edgesBelowBanner(useTopInsetTaken())

  const [join, setJoin] = useState<LiveJoin | null>(null)
  const [joinErr, setJoinErr] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [hand, setHand] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [panel, setPanel] = useState<'none' | 'chat' | 'host'>('none')
  const [onlyHost, setOnlyHost] = useState(true)
  const [chatOn, setChatOn] = useState(true)
  // Şikayət: iştirakçı seçilir, vərəq dərhal onun adı ilə açılır, serverə məhz seçilən adam göndərilir.
  const [reportPick, setReportPick] = useState(false)
  const [reportWho, setReportWho] = useState<{ identity: string; name: string } | null>(null)
  const [reportOpen, setReportOpen] = useState(false)

  const info = useQuery({
    queryKey: ['live-session', id],
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('live_sessions')
        .select('id, title, state, host_id, starts_at, only_host_audio, chat_enabled, venues(capacity, name, kind)').eq('id', id).maybeSingle()
      if (error) throw dbFailure(error)
      return data as { id: string; title: string; state: string; host_id: string | null; starts_at: string; only_host_audio: boolean; chat_enabled: boolean; venues: { capacity: number; name: string; kind: 'classroom' | 'hall' } | null } | null
    },
  })

  // Qoşulma: server icazəni yoxlayır və LiveKit tokeni verir. Token bitəndə hook təzə tokenlə avtomatik qayıdır.
  const doJoin = useCallback(async () => {
    setJoinErr(null)
    try {
      const j = await api.liveJoin(id)
      setJoin(j); setOnlyHost(j.onlyHostAudio); setChatOn(j.chatEnabled)
      await lk.connect(j.url, j.token, async () => {
        const fresh = await api.liveJoin(id)
        setJoin(fresh); setOnlyHost(fresh.onlyHostAudio); setChatOn(fresh.chatEnabled)
        return { url: fresh.url, token: fresh.token }
      })
    } catch (e) {
      setJoinErr(errorMessage(e))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  useEffect(() => { void doJoin() }, [doJoin])
  // Ekrandan istənilən yolla çıxanda (geri jesti də daxil) serverə ayrıldığımızı bildiririk; webhook da bunu edir, təkrar zərərsizdir.
  useEffect(() => () => { api.liveLeave(id).catch(() => {}) }, [id])

  const leave = useCallback(async () => {
    await lk.disconnect()
    await api.liveLeave(id).catch(() => {})
    await qc.invalidateQueries({ queryKey: ['live-sessions'] })
    if (router.canGoBack()) router.back(); else router.replace('/live')
  }, [id, lk, qc])

  const myRole = lk.state.me?.role ?? join?.role ?? 'audience'
  const amHost = isHostRole(myRole)
  const isMainHost = info.data?.host_id === me

  // Rol dəyişəndə (söz verildi/alındı) bildiriş və əl vəziyyəti.
  const prevRole = useRef(myRole)
  useEffect(() => {
    if (prevRole.current !== myRole) {
      if (myRole === 'speaker') { setNotice(t.live.youCanSpeak); setHand(false) }
      if (myRole === 'audience' && prevRole.current === 'speaker') setNotice(null)
      prevRole.current = myRole
    }
  }, [myRole])

  // Öz əlimin vəziyyəti (host rədd edə bilər): qaldırılıbsa hər 5 saniyədən bir yoxla.
  useEffect(() => {
    if (!hand || !me) return
    const tick = setInterval(async () => {
      const { data } = await supabase.from('live_hands').select('id').eq('session_id', id).eq('user_id', me).is('resolved_at', null).limit(1)
      if (data && data.length === 0) setHand(false)
    }, 5000)
    return () => clearInterval(tick)
  }, [hand, id, me])

  // Host: əl qaldıranlar növbəsi
  const hands = useQuery({
    queryKey: ['hands', id],
    enabled: amHost && lk.state.status === 'connected',
    refetchInterval: 3000,
    queryFn: async () => (await api.hands(id)).hands,
  })

  const act = async (f: () => Promise<unknown>) => {
    setErr(null)
    try { await f() } catch (e) { setErr(errorMessage(e)) }
  }

  const pickReport = (identity: string, name: string) => {
    setReportPick(false)
    setReportWho({ identity, name })
    setReportOpen(true)
  }

  const toggleHand = () => act(async () => {
    if (hand) { await api.lowerHand(id); setHand(false) } else { await api.raiseHand(id); setHand(true) }
  })

  const state = info.data?.state ?? join?.state ?? 'scheduled'
  const capacity = info.data?.venues?.capacity ?? 30

  if (joinErr) {
    return (
      <SafeAreaView style={st.screen} edges={edges}>
        <View style={{ padding: space.lg, gap: space.lg }}>
          <ErrorBox message={joinErr} onRetry={doJoin} />
          <Button variant="quiet" label={t.common.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/live'))} />
        </View>
      </SafeAreaView>
    )
  }
  if (!join || lk.state.status === 'connecting' || lk.state.status === 'idle') return <SafeAreaView style={st.screen} edges={edges}><Loading /></SafeAreaView>

  const reportSheet = reportWho ? (
    <ReportSheet key="report" visible={reportOpen} target={{ kind: 'profile', target: 0, name: reportWho.name }}
      live={async (reason, note) => {
        const r = await api.liveReport(id, reportWho.identity, reason, note)
        return { no: r.no, name: r.name, username: null, avatar_url: null, premium: false, role: null, private: false }
      }}
      onClose={() => setReportOpen(false)} onReported={() => {}} />
  ) : null

  if (lk.state.status === 'ended' || lk.state.status === 'removed' || state === 'ended' || state === 'cancelled') {
    return (
      <SafeAreaView style={st.screen} edges={edges}>
        <View style={{ padding: space.xl, gap: space.lg, alignItems: 'center' }}>
          <View style={st.endIcon}><Icon name={lk.state.status === 'removed' ? 'exit' : 'bell'} size={30} color={colors.gold} /></View>
          <P>{lk.state.status === 'removed' ? t.live.removed : t.live.ended}</P>
          <Button label={t.common.back} onPress={leave} />
        </View>
        {/* Dərs bitəndə yazılan şikayət itmir (eyni `key`: vərəq yenidən qurulmur); server onu dərsdən sonra da qəbul edir. */}
        {reportSheet}
      </SafeAreaView>
    )
  }

  const peers = lk.state.peers
  const hostPeer = peers.find((p) => p.role === 'host') ?? peers.find((p) => p.role === 'cohost')
  const screenPeer = peers.find((p) => isHostRole(p.role) && p.screen)
  const seated = peers.filter((p) => !isHostRole(p.role))
  const desks = seatMap(seated, deskCount(capacity, seated.map((p) => p.seat ?? 0).filter(Boolean)))
  const raised = new Set((hands.data ?? []).map((h) => h.user_id))
  if (hand && me) raised.add(me)

  const stage = (
    <View style={st.board} accessibilityLabel={t.live.title}>
      {screenPeer?.screen ? (
        <VideoTile track={screenPeer.screen} fit="contain" style={StyleSheet.absoluteFill} />
      ) : hostPeer?.camera ? (
        <VideoTile track={hostPeer.camera} mirror={hostPeer.isLocal} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={st.boardEmpty}>
          <Text style={st.boardTitle}>{join.title}</Text>
          <Text style={st.boardSub}>{hostPeer ? t.live.stageEmpty : t.live.waitingHost}</Text>
        </View>
      )}
      {screenPeer?.screen && hostPeer?.camera ? (
        <VideoTile track={hostPeer.camera} mirror={hostPeer.isLocal} style={st.pip} />
      ) : null}
      {hostPeer && (
        <View style={[st.hostTag, hostPeer.speaking && { borderColor: colors.brass }]}>
          <Icon name={hostPeer.micOn ? 'mic' : 'micOff'} size={13} color={hostPeer.micOn ? colors.ivory : colors.ivoryFaint} />
          <Text style={st.hostTagTxt}>{hostPeer.name} · {t.live.host}</Text>
        </View>
      )}
      {state === 'live' && <View style={st.liveDot}><View style={st.liveDotMark} /><Text style={st.liveDotTxt}>{t.live.liveNow}</Text></View>}
    </View>
  )

  const seats = (
    <View style={st.floor}>
      <View style={st.desks}>
        {desks.map(({ seat, peer }) => (
          <Desk key={seat} seat={seat} peer={peer} raised={!!peer && raised.has(peer.identity)} />
        ))}
      </View>
    </View>
  )

  return (
    <SafeAreaView style={st.screen} edges={edges}>
      <View style={st.top}>
        <Text style={st.title} numberOfLines={1}>{join.title}</Text>
        <View style={st.countBox} accessibilityLabel={`${peers.length}`}><Icon name="users" size={15} color={colors.ivoryDim} /><Text style={st.count}>{peers.length}</Text></View>
      </View>
      {lk.state.status === 'reconnecting' && <Banner text={t.live.reconnecting} />}
      {state === 'scheduled' && !amHost && <Banner text={t.live.notStarted} />}
      {lk.state.audioBlocked && <Pressable onPress={lk.startAudio} accessibilityRole="button" style={st.audioBtn}><Icon name="volume" size={18} color={colors.onGold} /><Text style={{ color: colors.onGold, fontWeight: '600' }}>{t.live.unmute}</Text></Pressable>}
      {notice && <Banner text={notice} tone="ok" />}
      {(err || lk.state.error) && <View style={{ paddingHorizontal: space.md }}><ErrorBox message={err || lk.state.error} onRetry={err ? undefined : lk.state.status === 'error' ? doJoin : lk.clearError} /></View>}

      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space.md, gap: space.md }}>
          {stage}
          {seats}
        </ScrollView>
        {panel !== 'none' && (
          <View style={[st.side, wide ? { width: 360, borderLeftWidth: 1 } : { height: 320, borderTopWidth: 1 }]}>
            {panel === 'chat' && config.liveChat ? (
              <ChatPanel session={id} enabled={chatOn} peers={peers} me={me} />
            ) : (
              <HostPanel
                session={id} state={state} isMainHost={isMainHost} onlyHost={onlyHost} chatOn={chatOn} hands={hands.data ?? []} peers={peers}
                onState={(s) => act(async () => { await api.setState(id, s); await info.refetch() })}
                onSettings={(x) => act(async () => { const r = await api.settings(id, x); setOnlyHost(r.onlyHostAudio); setChatOn(r.chatEnabled) })}
                onRole={(target, role) => act(async () => { await api.setRole(id, target, role); await hands.refetch() })}
                onBan={(target) => act(async () => { await api.ban(id, target); await hands.refetch() })}
              />
            )}
          </View>
        )}
      </View>

      <View style={st.controls} accessibilityRole="toolbar">
        {lk.state.canPublish && (
          <Ctl testID="ctl-mic" icon={lk.state.me?.micOn ? 'mic' : 'micOff'} label={lk.state.me?.micOn ? t.live.mic : t.live.micOff} on={!!lk.state.me?.micOn} onPress={lk.toggleMic} />
        )}
        {amHost && <Ctl testID="ctl-cam" icon="camera" label={t.live.cam} on={!!lk.state.me?.camera} onPress={lk.toggleCamera} />}
        {amHost && supportsScreenShare && <Ctl testID="ctl-screen" icon="screen" label={t.live.screen} on={!!lk.state.me?.screen} onPress={lk.toggleScreen} />}
        {!amHost && <Ctl testID="ctl-hand" icon="hand" label={hand ? t.live.lower : t.live.raise} on={hand} onPress={toggleHand} />}
        {config.liveChat && <Ctl testID="ctl-chat" icon="chat" label={t.live.chat} on={panel === 'chat'} onPress={() => setPanel(panel === 'chat' ? 'none' : 'chat')} />}
        {amHost && <Ctl testID="ctl-host" icon="sliders" label={t.live.host} on={panel === 'host'} onPress={() => setPanel(panel === 'host' ? 'none' : 'host')} badge={(hands.data ?? []).length} />}
        <Ctl testID="ctl-report" icon="flag" label={t.live.report} onPress={() => setReportPick(true)} />
        <Ctl testID="ctl-leave" icon="exit" label={t.live.leave} danger onPress={leave} />
      </View>

      <Sheet testID="live-report-pick" visible={reportPick} title={t.live.reportTitle} onClose={() => setReportPick(false)}>
        {peers.some((p) => !p.isLocal) ? (
          <>
            <P dim small>{t.live.reportLead}</P>
            <Group>
              {peers.filter((p) => !p.isLocal).map((p) => (
                <ListRow key={p.identity} testID={`live-report-${p.identity}`} title={p.name} sub={isHostRole(p.role) ? t.live.host : p.seat ? t.live.seat(p.seat) : undefined}
                  onPress={() => pickReport(p.identity, p.name)} />
              ))}
            </Group>
          </>
        ) : <P dim>{t.live.reportNone}</P>}
        <Button variant="quiet" label={t.common.cancel} onPress={() => setReportPick(false)} />
      </Sheet>
      {reportSheet}
    </SafeAreaView>
  )
}

function Banner({ text, tone = 'warn' }: { text: string; tone?: 'warn' | 'ok' }) {
  return (
    <View style={[st.banner, { borderColor: tone === 'ok' ? colors.ok : colors.warn }]} accessibilityLiveRegion="polite">
      <Text style={{ color: colors.chalk, fontSize: font.small }}>{text}</Text>
    </View>
  )
}

function Ctl({ icon, label, on, onPress, danger, testID, badge }: { icon: IconName; label: string; on?: boolean; onPress: () => void; danger?: boolean; testID?: string; badge?: number }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} aria-selected={!!on}
      style={({ pressed }) => [st.ctl, on && st.ctlOn, danger && st.ctlDanger, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} size={22} color={danger ? colors.onBtn : on ? colors.goldBright : colors.ivory} />
      <Text style={[st.ctlTxt, on && { color: colors.goldBright }, danger && { color: colors.onBtn }]} numberOfLines={1}>{label}</Text>
      {badge ? <View style={st.badge}><Text style={{ color: colors.ink, fontSize: 11, fontWeight: '900' }}>{badge}</Text></View> : null}
    </Pressable>
  )
}

function Desk({ seat, peer, raised }: { seat: number; peer: Peer | null; raised: boolean }) {
  return (
    <View style={st.desk} accessibilityLabel={peer ? `${t.live.seat(seat)}: ${peer.name}${peer.isLocal ? ` (${t.live.you})` : ''}` : t.live.seat(seat)}>
      <View style={[st.avatar, !peer && st.avatarEmpty, peer?.speaking && st.speaking, peer?.isLocal && { borderColor: colors.brass }]}>
        {peer ? <Text style={st.avatarTxt}>{initials(peer.name)}</Text> : <Text style={st.seatNo}>{seat}</Text>}
        {raised && <View style={st.handIcon}><Icon name="hand" size={13} color={colors.onGold} strokeWidth={2.2} /></View>}
        {peer?.role === 'speaker' && <View style={st.micIcon}><Icon name={peer.micOn ? 'mic' : 'micOff'} size={11} color={peer.micOn ? colors.ok : colors.ivoryFaint} strokeWidth={2.2} /></View>}
      </View>
      <View style={st.deskTop} />
      <Text style={st.deskName} numberOfLines={1}>{peer ? (peer.isLocal ? t.live.you : peer.name.split(' ')[0]) : ''}</Text>
    </View>
  )
}

function HostPanel({ session, state, isMainHost, onlyHost, chatOn, hands, peers, onState, onSettings, onRole, onBan }: {
  session: string; state: string; isMainHost: boolean; onlyHost: boolean; chatOn: boolean; hands: Hand[]; peers: Peer[]
  onState: (s: 'live' | 'ended') => void; onSettings: (x: { onlyHostAudio?: boolean; chatEnabled?: boolean }) => void
  onRole: (target: string, role: 'speaker' | 'audience' | 'cohost') => void; onBan: (target: string) => void
}) {
  const others = peers.filter((p) => !p.isLocal && p.role !== 'host')
  // Geri dönməyən əməllər təsdiqlə (D-305): dərsi bitirmək basıb saxlamaqla, iştirakçını çıxarmaq təsdiq pəncərəsi ilə.
  const [ask, setAsk] = useState<{ kind: 'end' } | { kind: 'ban'; identity: string; name: string } | null>(null)
  return (
    <>
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      {state === 'scheduled' && <Button testID="host-start" label={t.live.start} onPress={() => onState('live')} />}
      {state === 'live' && <Button testID="host-end" variant="danger" label={t.live.end} onPress={() => setAsk({ kind: 'end' })} />}
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Button testID="host-onlyhost" small variant={onlyHost ? 'primary' : 'quiet'} label={`${t.live.onlyHost}: ${onlyHost ? t.common.yes : t.common.no}`} onPress={() => onSettings({ onlyHostAudio: !onlyHost })} />
        {config.liveChat && <Button small variant={chatOn ? 'primary' : 'quiet'} label={`${t.live.chatOn}: ${chatOn ? t.common.yes : t.common.no}`} onPress={() => onSettings({ chatEnabled: !chatOn })} />}
      </View>
      {onlyHost && <P dim small>{t.live.onlyHostNote}</P>}

      <Text style={st.panelH}>{t.live.hands} ({hands.length})</Text>
      {hands.length === 0 && <P dim small>{t.live.noHands}</P>}
      {hands.map((h, i) => (
        <View key={h.user_id} style={st.row} testID={`hand-${i}`}>
          <Text style={st.rowTxt} numberOfLines={1}>{i + 1}. {h.name}{h.seat ? ` · ${t.live.seat(h.seat)}` : ''}</Text>
          <Button small label={t.live.grant} onPress={() => onRole(h.user_id, 'speaker')} />
          <Button small variant="quiet" label={t.live.dismiss} onPress={() => onRole(h.user_id, 'audience')} />
        </View>
      ))}

      <Attendance session={session} />

      <Text style={st.panelH}>{t.live.participants} ({others.length})</Text>
      {others.map((p) => (
        <View key={p.identity} style={st.row}>
          <Text style={st.rowTxt} numberOfLines={1}>{p.name}{p.seat ? ` · ${p.seat}` : ''}{p.role !== 'audience' ? ` · ${p.role}` : ''}</Text>
          {p.role === 'speaker' && <Button small variant="quiet" label={t.live.revoke} onPress={() => onRole(p.identity, 'audience')} />}
          {isMainHost && p.role !== 'cohost' && <Button small variant="quiet" label={t.live.cohost} onPress={() => onRole(p.identity, 'cohost')} />}
          {p.role !== 'host' && <Button small variant="danger" label={t.live.remove} onPress={() => setAsk({ kind: 'ban', identity: p.identity, name: p.name })} />}
        </View>
      ))}
    </ScrollView>
    <Sheet testID="host-confirm-sheet" visible={ask !== null} title={ask?.kind === 'ban' ? t.live.removeTitle : t.live.endTitle} onClose={() => setAsk(null)}>
      <P dim>{ask?.kind === 'ban' ? t.live.removeLead(ask.name) : t.live.endLead}</P>
      {ask?.kind === 'ban' ? (
        <Button testID="host-ban-confirm" variant="danger" label={t.live.remove} onPress={() => { onBan(ask.identity); setAsk(null) }} />
      ) : (
        <HoldButton testID="host-end-confirm" variant="danger" label={t.live.end} hint={t.hold.hint} onConfirm={() => { onState('ended'); setAsk(null) }} />
      )}
      <Button testID="host-confirm-cancel" variant="quiet" label={t.common.cancel} onPress={() => setAsk(null)} />
    </Sheet>
    </>
  )
}

function Attendance({ session }: { session: string }) {
  const [on, setOn] = useState(false)
  const q = useQuery({ queryKey: ['attendance', session], enabled: on, refetchInterval: on ? 15_000 : false, queryFn: async () => (await api.attendance(session)).rows })
  if (!on) return <Button small variant="ghost" testID="host-attendance" label={t.live.attendanceLoad} onPress={() => setOn(true)} />
  return (
    <View style={{ gap: 4 }} testID="attendance">
      <Text style={st.panelH}>{t.live.attendance}</Text>
      {(q.data ?? []).map((r) => (
        <Text key={r.user_id} style={st.rowTxt}>№{r.student_no} · {r.name || '—'} · {r.minutes} {t.live.minutes}{r.banned ? ` · ${t.live.bannedTag}` : ''}</Text>
      ))}
    </View>
  )
}

function ChatPanel({ session, enabled, peers, me }: { session: string; enabled: boolean; peers: Peer[]; me?: string }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const names = useMemo(() => new Map(peers.map((p) => [p.identity, p.isLocal ? t.live.you : p.name])), [peers])

  const merge = useCallback((list: ChatMsg[]) => {
    setMsgs((prev) => {
      const by = new Map(prev.map((m) => [m.id, m]))
      for (const m of list) by.set(m.id, m)
      return [...by.values()].sort((a, b) => a.id - b.id).slice(-200)
    })
  }, [])

  useEffect(() => {
    let alive = true
    const load = () => supabase.from('live_chat').select('id, user_id, body, created_at').eq('session_id', session).order('id', { ascending: false }).limit(50)
      .then(({ data }) => { if (alive && data) merge(data as ChatMsg[]) })
    void load()
    const timers: ReturnType<typeof setTimeout>[] = []
    let poll: ReturnType<typeof setInterval> | null = null
    const stopPoll = () => { if (poll) { clearInterval(poll); poll = null } }
    // Realtime: RLS tətbiq olunur, yalnız iştirakçılar alır.
    // Yarış boşluqları: (1) abunə qurulana qədər gələn mesajlar; (2) server WAL axınını ilk abunədə işə salır və
    // SUBSCRIBED-dən sonra bir neçə saniyə hadisə buraxa bilər (lokal stekdə müşahidə olunub). Ona görə SUBSCRIBED-də
    // dərhal və 3 saniyə sonra yenidən oxuyuruq. Kanal xətada olanda isə 10 saniyədən bir oxuyuruq (yalnız o vaxt: miqyas üçün).
    const ch = supabase.channel(`chat:${session}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_chat', filter: `session_id=eq.${session}` }, (payload) => {
        if (!alive) return
        merge([payload.new as ChatMsg])
      })
      .subscribe((status) => {
        // Bağlandıqdan sonra gələn status (məs. oflaynda CHANNEL_ERROR) təmizlənməyən interval/taymer qurmasın.
        if (!alive) return
        if (status === 'SUBSCRIBED') {
          stopPoll()
          void load()
          timers.push(setTimeout(() => { if (alive) void load() }, 3000))
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          poll ??= setInterval(() => { if (alive) void load() }, 10_000)
        }
      })
    return () => { alive = false; stopPoll(); timers.forEach(clearTimeout); void supabase.removeChannel(ch) }
  }, [session, merge])

  const send = async () => {
    const b = text.trim()
    if (!b) return
    setErr(null)
    try {
      const r = await api.chat(session, b)
      setText('')
      // Öz mesajımızı dərhal göstəririk (realtime gecikə bilər); eyni id gələndə təkrarlanmır.
      if (typeof r.id === 'number' && me) merge([{ id: r.id, user_id: me, body: b, created_at: new Date().toISOString() }])
    } catch (e) { setErr(errorMessage(e)) }
  }

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={msgs} keyExtractor={(m) => String(m.id)} contentContainerStyle={{ padding: space.md, gap: space.sm }}
        renderItem={({ item }) => (
          <View>
            {/* Ad mətni: bəzək qızılısı (`brass`) fonda 2.0:1 idi, `goldBright` 5.3:1-dir (WCAG AA, D-701). */}
            <Text style={{ color: colors.goldBright, fontSize: font.tiny, fontWeight: '700' }}>{(item.user_id && names.get(item.user_id)) || t.system.participant}</Text>
            <Text style={{ color: colors.chalk, fontSize: font.small }}>{item.body}</Text>
          </View>
        )}
      />
      {err ? <View style={{ paddingHorizontal: space.sm }}><ErrorBox message={err} /></View> : null}
      <View style={st.chatBar}>
        <TextInput testID="chat-input" style={st.chatInput} value={text} onChangeText={setText} placeholder={enabled ? t.live.chatPh : t.live.chatOn + ': ' + t.common.no}
          placeholderTextColor={colors.ivoryFaint} editable={enabled} maxLength={500} onSubmitEditing={send} accessibilityLabel={t.live.chatPh} />
        <Button testID="chat-send" small label={t.live.send} onPress={send} disabled={!enabled || !text.trim()} />
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.boardDeep },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, minHeight: 48, gap: space.sm },
  title: { flex: 1, color: colors.ivory, fontFamily: font.serif, fontSize: font.h3 + 2 },
  count: { color: colors.ivoryDim, fontWeight: '600', fontVariant: ['tabular-nums'] },
  countBox: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  endIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldWash, borderWidth: 1, borderColor: colors.goldLine },
  banner: { marginHorizontal: space.md, marginBottom: space.sm, padding: space.sm, borderRadius: radius.md, borderWidth: 1, backgroundColor: colors.panel },
  audioBtn: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'center', backgroundColor: colors.gold, paddingHorizontal: space.lg, minHeight: touch, justifyContent: 'center', borderRadius: radius.pill, marginBottom: space.sm },
  board: { aspectRatio: 16 / 9, width: '100%', maxWidth: 1100, alignSelf: 'center', backgroundColor: colors.nightDeep, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.lg, overflow: 'hidden' },
  boardEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, gap: space.sm },
  boardTitle: { color: colors.chalk, fontSize: font.h2, fontFamily: font.serif, textAlign: 'center' },
  boardSub: { color: colors.chalkDim, fontSize: font.small, textAlign: 'center' },
  pip: { position: 'absolute', right: 8, bottom: 8, width: '24%', aspectRatio: 4 / 3, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.brass },
  hostTag: { flexDirection: 'row', alignItems: 'center', gap: 6, position: 'absolute', left: 8, bottom: 8, backgroundColor: colors.overlay, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 4, borderWidth: 2, borderColor: 'transparent' },
  hostTagTxt: { color: colors.chalk, fontSize: font.tiny, fontWeight: '700' },
  liveDot: { flexDirection: 'row', alignItems: 'center', gap: 6, position: 'absolute', left: 8, top: 8, backgroundColor: colors.badSolid, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 3 },
  liveDotMark: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.onBtn },
  liveDotTxt: { color: colors.onBtn, fontSize: font.tiny, fontWeight: '700' },
  floor: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.md, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  desks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md },
  desk: { width: 72, alignItems: 'center', gap: 2 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.panel, borderWidth: 2, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  avatarEmpty: { backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: colors.line },
  speaking: { borderColor: colors.ok, shadowColor: colors.ok, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  avatarTxt: { color: colors.chalk, fontWeight: '800' },
  seatNo: { color: colors.ivoryFaint, fontSize: font.tiny },
  handIcon: { position: 'absolute', top: -8, right: -10, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.gold },
  micIcon: { position: 'absolute', bottom: -6, right: -8, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.nightDeep, borderWidth: 1, borderColor: colors.lineStrong },
  deskTop: { width: 60, height: 3, backgroundColor: colors.lineStrong, borderRadius: 2, marginTop: 4 },
  deskName: { color: colors.chalkDim, fontSize: 11, maxWidth: 72 },
  side: { backgroundColor: colors.board, borderColor: colors.boardLine },
  panelH: { color: colors.chalk, fontWeight: '800', fontSize: font.body, marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexWrap: 'wrap' },
  rowTxt: { color: colors.chalk, flex: 1, minWidth: 120, fontSize: font.small },
  controls: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: space.sm, padding: space.sm, borderTopWidth: 1, borderTopColor: colors.boardLine, backgroundColor: colors.board },
  ctl: { minWidth: 68, minHeight: 58, gap: 3, paddingHorizontal: space.sm, borderRadius: radius.md + 2, backgroundColor: colors.surfaceHi, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  ctlOn: { backgroundColor: colors.goldWash, borderColor: colors.goldLine },
  ctlDanger: { backgroundColor: colors.badSolid, borderColor: colors.badSolid },
  ctlTxt: { color: colors.ivoryDim, fontSize: 11, fontWeight: '500' },
  badge: { position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.brass, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  chatBar: { flexDirection: 'row', gap: space.sm, padding: space.sm, borderTopWidth: 1, borderTopColor: colors.boardLine, alignItems: 'center' },
  chatInput: { flex: 1, minHeight: touch, color: colors.chalk, backgroundColor: colors.boardDeep, borderRadius: radius.md, paddingHorizontal: space.md, borderWidth: 1, borderColor: colors.boardLine },
})
